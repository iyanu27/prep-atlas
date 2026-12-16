// Interview question banks: Terraform, AWS, Azure (original content).
// Format: plain JS, double-quoted strings only. Appends to window.DEVOPS_IQ.
window.DEVOPS_IQ = (window.DEVOPS_IQ || []).concat([
  {
    id: "terraform",
    title: "Terraform and OpenTofu",
    blurb: "State and backends, the plan/apply lifecycle, modules, refactoring with import/moved/removed, testing, CI/CD and policy, plus the state and drift incidents every IaC team eventually hits.",
    items: [
      // ===================== State and backends =====================
      {
        id: "terraform-what-is-state",
        cat: "State and backends",
        level: "E",
        q: "What is Terraform state, why does it exist, and why should it never live on a laptop?",
        a: [
          "State is Terraform's record of which real object each resource address maps to, plus the attribute values it last saw. Without it Terraform could not tell that aws_s3_bucket.logs is the bucket with a particular name, could not compute a diff, and could not know what to destroy when I delete a block. It also caches attributes so plan does not have to rediscover the dependency graph from the cloud APIs every time.",
          "On a laptop it breaks three ways: nobody else can see it so two people create duplicates, there is no locking so concurrent applies corrupt it, and it contains secrets in plain text, such as database passwords and generated keys. So from day one I use a remote backend: S3 with versioning and encryption on AWS, an Azure Storage blob container, GCS, or HCP Terraform. Versioning matters because the fastest recovery from a bad state write is restoring the previous object version.",
          "I also treat state as sensitive data: restricted IAM on the bucket, encryption with a customer managed key where required, and no one reading it casually. OpenTofu adds client-side state encryption on top, which is one of the concrete feature differences between the two tools."
        ],
        code: {
          lang: "hcl",
          src: [
            "terraform {",
            "  backend \"s3\" {",
            "    bucket       = \"acme-tfstate-prod\"",
            "    key          = \"network/terraform.tfstate\"",
            "    region       = \"eu-west-1\"",
            "    encrypt      = true",
            "    use_lockfile = true   # S3-native locking, no DynamoDB table needed on recent versions",
            "  }",
            "}"
          ]
        },
        followups: [
          "What exactly is in state that makes it sensitive?",
          "How would you recover if someone overwrote state with an old copy?",
          "Can you run Terraform without state at all?"
        ]
      },
      {
        id: "terraform-state-locking",
        cat: "State and backends",
        level: "E",
        q: "How does state locking work, and how has it changed for the S3 backend?",
        a: [
          "Before any operation that can write state (plan with refresh, apply, import, state mv) Terraform acquires a lock from the backend and releases it at the end. If a second run tries at the same time it fails with a lock error showing who holds it, when and which operation. That stops two applies from interleaving writes and corrupting state.",
          "Each backend implements locking differently. Azure blob uses a blob lease, GCS uses a lock object, HCP Terraform serialises runs per workspace. For S3 the classic setup was a DynamoDB table with a LockID key. Newer Terraform and OpenTofu releases support use_lockfile, which writes a .tflock object next to the state using S3 conditional writes, and HashiCorp has deprecated the DynamoDB option. On a migration I enable both for a while, then remove the DynamoDB settings once every pipeline is on a version that supports the lockfile.",
          "The habit that matters is never running with -lock=false outside of a genuine emergency, and serialising applies per state in CI so humans and pipelines are not racing each other in the first place."
        ],
        followups: [
          "What happens if the process holding the lock is killed?",
          "Why would you keep DynamoDB locking during a migration?",
          "How do you serialise applies in GitHub Actions?"
        ]
      },
      {
        id: "terraform-state-layout",
        cat: "State and backends",
        level: "M",
        q: "How do you decide how to split state? One big state or many small ones?",
        a: [
          "I split by blast radius, rate of change and ownership. A typical layout per environment is network, shared platform (EKS or AKS cluster, DNS zones), data stores, and then per-service stacks. Networking changes rarely and breaking it is catastrophic, so it should not be in the same plan as an app team's SQS queue that changes weekly.",
          "Small states give fast plans, smaller lock contention, and least privilege, because the pipeline for an app stack does not need permission to delete the VPC. The cost is wiring: outputs from one stack become inputs for another. I prefer reading them through data sources or SSM parameters rather than terraform_remote_state, because remote_state needs read access to the whole upstream state file including its secrets.",
          "The anti-patterns are both extremes: one monolith with thousands of resources and fifteen-minute plans where everyone blocks each other, and hundreds of tiny states with circular dependencies that need a specific apply order nobody has written down. Tools like Terragrunt or Terraform Stacks help orchestrate many states, but the split itself is a design decision."
        ],
        followups: [
          "Why avoid terraform_remote_state?",
          "How do you handle a dependency that goes both ways between two stacks?",
          "Where do you put IAM roles that several stacks need?"
        ]
      },
      {
        id: "terraform-workspaces-vs-dirs",
        cat: "State and backends",
        level: "M",
        q: "Workspaces or separate directories for dev, staging and prod?",
        a: [
          "CLI workspaces give you multiple state files for the same configuration and the same backend. They are fine for short-lived copies, like an ephemeral environment per pull request, where the code is identical and only a name changes. For long-lived environments I use separate directories or separate root modules per environment that call the same versioned modules.",
          "The reasons: prod usually needs different backend credentials, a different account or subscription, and a different approval flow, which a shared backend config makes awkward. Workspaces also make it too easy to be in the wrong one; terraform workspace show is not something people check before apply. And with directories the differences between environments are explicit in code review instead of hidden in a map keyed by terraform.workspace.",
          "Note that HCP Terraform workspaces are a different concept: there each workspace is a full unit with its own variables, permissions and run history, and one per environment per stack is the normal pattern."
        ],
        followups: [
          "How would you promote a module version from dev to prod with directories?",
          "When would you still use terraform.workspace in code?"
        ]
      },
      // ===================== Workflow and lifecycle =====================
      {
        id: "terraform-plan-apply-lifecycle",
        cat: "Workflow and lifecycle",
        level: "E",
        q: "Walk me through what happens in init, plan and apply.",
        a: [
          "init configures the backend, downloads providers matching the version constraints and records their exact versions and checksums in .terraform.lock.hcl, and fetches modules. I commit the lock file so every machine uses the same provider build.",
          "plan reads state, refreshes it against the real APIs, evaluates the configuration into a dependency graph, and diffs desired against actual. Each resource gets an action: create, update in place, destroy, or replace when an attribute is ForceNew. apply executes those actions in graph order, in parallel where there are no dependencies (ten at a time by default), and writes state as each resource completes.",
          "In CI I always save the plan with -out and apply exactly that file, so what was reviewed is what runs. If state changed between plan and apply, applying a saved plan fails as stale instead of doing something different from what was approved."
        ],
        code: {
          lang: "bash",
          src: [
            "terraform init -input=false",
            "terraform plan -input=false -out=tfplan",
            "terraform show -json tfplan > plan.json   # feed to policy checks",
            "terraform apply -input=false tfplan"
          ]
        },
        followups: [
          "What does -refresh-only do and when do you use it?",
          "Why commit .terraform.lock.hcl?",
          "What makes an attribute force a replacement?"
        ]
      },
      {
        id: "terraform-for-each-vs-count",
        cat: "Workflow and lifecycle",
        level: "E",
        q: "When do you use for_each versus count?",
        a: [
          "count indexes instances by number, so they are addressed as aws_instance.web[0], [1], [2]. If I remove the middle item from a list, everything after it shifts index and Terraform wants to destroy and recreate them. That makes count a trap for collections of distinct things.",
          "for_each keys instances by a string from a map or set, so removing one key only affects that instance. I use for_each for anything that is a collection of named things: subnets per AZ, buckets, users, DNS records. I use count for exactly two cases: identical interchangeable copies, and the on/off toggle pattern count = var.enabled ? 1 : 0.",
          "A limit with for_each is that the keys must be known at plan time, so I cannot key on an attribute that only exists after apply, like a generated ID. Converting from count to for_each later is a refactor I do with moved blocks so nothing is recreated."
        ],
        code: {
          lang: "hcl",
          src: [
            "resource \"aws_subnet\" \"private\" {",
            "  for_each          = var.private_subnets   # { \"a\" = \"10.0.1.0/24\", \"b\" = \"10.0.2.0/24\" }",
            "  vpc_id            = aws_vpc.main.id",
            "  cidr_block        = each.value",
            "  availability_zone = \"${var.region}${each.key}\"",
            "}"
          ]
        },
        followups: [
          "What error do you get when for_each keys depend on unknown values?",
          "How do you migrate an existing count resource to for_each?"
        ]
      },
      {
        id: "terraform-lifecycle-rules",
        cat: "Workflow and lifecycle",
        level: "M",
        q: "Explain the lifecycle meta-argument options and when you have used each.",
        a: [
          "create_before_destroy flips the replacement order so the new object exists before the old one is removed. I use it for things like launch templates, certificates and security groups attached to running resources; the catch is that names must be unique, so I use name_prefix instead of a fixed name.",
          "prevent_destroy makes any plan that would destroy the resource fail. I put it on stateful things such as production databases, KMS keys and state buckets. It only protects against Terraform destroying it while the block is still in code; deleting the block removes the protection too, so it is a seatbelt, not a lock.",
          "ignore_changes tells Terraform to stop reconciling specific attributes, for example desired_count on an ECS service managed by autoscaling, or tags that another system writes. I keep it narrow and never use ignore_changes = all except temporarily. replace_triggered_by forces a replacement when another resource or attribute changes. Then precondition and postcondition blocks validate assumptions, such as an AMI being from the right owner, and fail the plan with a clear message."
        ],
        followups: [
          "Why does create_before_destroy propagate to dependencies?",
          "How would you protect a database beyond prevent_destroy?",
          "What is the difference between a precondition and a variable validation?"
        ]
      },
      {
        id: "terraform-sensitive-values",
        cat: "Workflow and lifecycle",
        level: "M",
        q: "How do you handle secrets and sensitive values in Terraform?",
        a: [
          "First, sensitive = true on variables and outputs only redacts them in CLI output and plan; the values still land in state in plain text. So the real controls are on state: encrypted backend, tight access, and no copies in CI artifacts.",
          "Second, I avoid putting secrets into Terraform at all where possible. Let the service generate and own the secret, for example RDS with manage_master_user_password so the password lives in Secrets Manager, or reference a secret by ARN and let the workload read it at runtime. Newer Terraform versions add ephemeral resources and write-only arguments specifically so a value can be passed to a provider without being persisted in state or plan, which is the right direction for passwords.",
          "Third, nothing secret goes into tfvars in git. CI injects TF_VAR_ environment variables from the secret store, cloud credentials come from OIDC federation rather than static keys, and I make sure plan output is not posted to a public pull request comment without redaction."
        ],
        followups: [
          "Does marking an output sensitive stop it appearing in terraform output -json?",
          "How does OpenTofu state encryption change this picture?"
        ]
      },
      {
        id: "terraform-provider-versioning",
        cat: "Workflow and lifecycle",
        level: "E",
        q: "How do you pin and upgrade providers and Terraform itself?",
        a: [
          "In root modules I use required_providers with a pessimistic constraint such as ~> 6.0 for the AWS provider, plus required_version for the CLI, and the lock file pins the exact build. In reusable modules I set only a minimum (>= 5.0) so I do not block consumers, and let the root decide.",
          "Upgrades are deliberate: Renovate or Dependabot opens a pull request that bumps the constraint and runs terraform init -upgrade, CI produces plans for every stack, and I read the provider changelog for major versions because those are where defaults change and resources get split or renamed. A clean plan with no changes is the success criterion.",
          "I also run terraform providers lock for every platform the team uses (linux_amd64, darwin_arm64) so the lock file is valid for both laptops and CI runners."
        ],
        code: {
          lang: "hcl",
          src: [
            "terraform {",
            "  required_version = \">= 1.9\"",
            "  required_providers {",
            "    aws = { source = \"hashicorp/aws\", version = \"~> 6.0\" }",
            "  }",
            "}"
          ]
        },
        followups: [
          "What breaks if the lock file only has hashes for one platform?",
          "How do you handle a provider major upgrade across 40 stacks?"
        ]
      },
      // ===================== Modules and code structure =====================
      {
        id: "terraform-module-design",
        cat: "Modules and code structure",
        level: "M",
        q: "What makes a good Terraform module, and how do you version and distribute them?",
        a: [
          "A good module wraps an opinion, not a single resource. A module that just exposes every argument of aws_s3_bucket adds nothing; a module that creates a bucket with encryption, versioning, public access block, lifecycle rules and a sane policy, exposing only a handful of inputs, encodes our standards. Inputs are typed with validation blocks, outputs expose what consumers need (IDs, ARNs), and it has no provider blocks inside so the caller controls regions and credentials.",
          "For distribution I use semantic versioning with git tags or a private registry (HCP Terraform, a self-hosted registry, or plain git sources with ?ref=v2.3.1). Callers pin exact versions or a tight range. Breaking changes, including anything that would cause a replace, get a major version and moved blocks inside the module so consumers can upgrade without recreating resources.",
          "Each module repo has examples that double as tests, terraform test or Terratest runs in CI, terraform-docs generates the README, and a CHANGELOG explains upgrades. I keep the nesting shallow; modules calling modules calling modules make plans hard to read and refactors painful."
        ],
        followups: [
          "Why should a module not declare its own provider block?",
          "Monorepo or one repo per module?",
          "How do you roll a breaking module change out to 30 consumers?"
        ]
      },
      {
        id: "terraform-dry-environments",
        cat: "Modules and code structure",
        level: "M",
        q: "How do you keep multiple environments DRY without making them identical?",
        a: [
          "The pattern I use is thin root modules per environment that call shared, versioned modules, with environment-specific values in that root (instance sizes, replica counts, CIDRs). Dev can run module version 2.4 while prod stays on 2.3 until it is promoted, which is actually a feature.",
          "Where the boilerplate gets heavy (backend config, provider config repeated in 40 folders) I either use Terragrunt to generate it, or rely on partial backend configuration with -backend-config files supplied by CI. Terraform Stacks and OpenTofu's support for variables in backend and module source blocks also reduce copy-paste.",
          "What I avoid is one root with giant maps keyed by environment and conditionals everywhere. It looks DRY but every change touches prod's plan, and reviewers cannot see at a glance how prod differs."
        ],
        followups: [
          "What does Terragrunt actually add over plain Terraform?",
          "How do you make sure prod and staging do not silently drift apart in config?"
        ]
      },
      {
        id: "terraform-opentofu-vs-terraform",
        cat: "Modules and code structure",
        level: "M",
        q: "What is the situation between Terraform and OpenTofu, and how would you choose?",
        a: [
          "In August 2023 HashiCorp moved Terraform from MPL 2.0 to the Business Source License 1.1 starting with 1.6; 1.5.7 was the last MPL release. BSL allows internal use, including running Terraform for your own company's infrastructure, but restricts offering a competing hosted product. OpenTofu forked from 1.5 under MPL 2.0, sits under the Linux Foundation and was accepted as a CNCF sandbox project in 2025. IBM completed its acquisition of HashiCorp in early 2025, and Terraform's license has stayed BSL since.",
          "For most end users the license itself does not block anything; the choice is about features, ecosystem and governance. OpenTofu has things like client-side state encryption, early variable evaluation in backend and module sources, and provider for_each. Terraform has HCP Terraform integration, Stacks, and features OpenTofu may not mirror. The two have diverged since the fork, so configurations using newer features of one may not run on the other, and the registries are separate though most providers are published to both.",
          "How I would choose: if the company is invested in HCP Terraform or Terraform Enterprise, stay. If they want an open-source license for policy reasons, are building a platform on top, or want state encryption, OpenTofu is a reasonable drop-in for code written against Terraform 1.5 to 1.6 era features. Either way I pin the tool version in CI so nobody mixes binaries against one state."
        ],
        followups: [
          "What does BSL actually forbid?",
          "How would you migrate a state from Terraform to OpenTofu, and back?",
          "Which features would block a migration?"
        ]
      },
      // ===================== Refactoring and import =====================
      {
        id: "terraform-import-blocks",
        cat: "Refactoring and import",
        level: "M",
        q: "How do you bring existing, manually created infrastructure under Terraform?",
        a: [
          "I use import blocks rather than the old terraform import command, because the import is declared in code, reviewed in a pull request and shows up in plan like any other change. Each block maps a resource address to the provider's import ID, and Terraform 1.7 onward lets import blocks use for_each for bulk imports.",
          "For a large estate I run terraform plan -generate-config-out=generated.tf, which writes HCL for the imported resources. That output is a starting point, not finished code: it includes every computed default, so I clean it up, move it into modules and replace hard-coded IDs with references.",
          "The success criterion is a plan that shows only imports and zero changes. If plan wants to modify something, either my code does not match reality or reality has drift I need to discuss before I overwrite it. Tools like terraformer or the cloud vendor exporters can help for discovery, but I still land everything through import blocks."
        ],
        code: {
          lang: "hcl",
          src: [
            "import {",
            "  to = aws_s3_bucket.logs",
            "  id = \"acme-prod-logs\"",
            "}",
            "",
            "# terraform plan -generate-config-out=generated.tf"
          ]
        },
        followups: [
          "Do you remove import blocks after applying?",
          "What if a resource type does not support import?"
        ]
      },
      {
        id: "terraform-moved-removed",
        cat: "Refactoring and import",
        level: "M",
        q: "What are moved and removed blocks, and why are they better than terraform state mv and state rm?",
        a: [
          "A moved block tells Terraform that an object at one address now lives at another: a rename, a move into a module, or count to for_each. Plan shows it as a move with no infrastructure change. A removed block, added in 1.7, says stop managing this object; with lifecycle destroy = false it drops it from state without deleting the real resource.",
          "They beat the state commands because they are declarative and travel with the code. With state mv someone has to run the right commands against every environment's state in the right order, outside of review, usually while holding the lock by hand. With moved blocks every environment picks up the refactor on its next plan through the normal pipeline, and module authors can ship moved blocks so consumers upgrade cleanly.",
          "I leave moved blocks in place for a while, at least until every state that uses the module has applied, and in published modules often permanently. The state commands are still there for emergencies, after a backup with terraform state pull."
        ],
        code: {
          lang: "hcl",
          src: [
            "moved {",
            "  from = aws_instance.web[0]",
            "  to   = aws_instance.web[\"blue\"]",
            "}",
            "",
            "removed {",
            "  from = aws_s3_bucket.legacy",
            "  lifecycle { destroy = false }",
            "}"
          ]
        },
        followups: [
          "Can a moved block move a resource between two different states?",
          "What happens if you delete a moved block too early?"
        ]
      },
      // ===================== Testing, CI/CD and policy =====================
      {
        id: "terraform-testing",
        cat: "Testing, CI/CD and policy",
        level: "M",
        q: "How do you test Terraform code?",
        a: [
          "I layer it. Cheap static checks on every commit: terraform fmt -check, terraform validate, tflint with provider rulesets, and a security scanner such as Checkov or Trivy. Those catch typos, invalid instance types and open security groups in seconds.",
          "Then the native terraform test framework, available since 1.6, for modules. Test files ending in .tftest.hcl contain run blocks with command = plan for fast assertion tests and command = apply for real integration tests that create and then destroy resources. Since 1.7 you can mock providers, so logic like naming, conditionals and validation can be tested without cloud credentials. For more complex behaviour, such as actually hitting an endpoint, Terratest in Go is still useful.",
          "Finally, the plan itself is a test artifact: every pull request posts a plan, policy checks run against the plan JSON, and integration tests for shared modules run in a sandbox account on a schedule so provider changes are caught before teams upgrade."
        ],
        code: {
          lang: "hcl",
          src: [
            "# tests/bucket.tftest.hcl",
            "run \"encryption_enabled\" {",
            "  command = plan",
            "  assert {",
            "    condition     = aws_s3_bucket_versioning.this.versioning_configuration[0].status == \"Enabled\"",
            "    error_message = \"Versioning must be enabled\"",
            "  }",
            "}"
          ]
        },
        followups: [
          "When are plan-only assertions not enough?",
          "How do you keep integration tests from leaking resources and cost?"
        ]
      },
      {
        id: "terraform-cicd",
        cat: "Testing, CI/CD and policy",
        level: "H",
        q: "Design a CI/CD pipeline for Terraform used by several teams.",
        a: [
          "On pull request: fmt, validate, tflint and a security scan, then plan for every affected stack (detected from changed paths), with the plan summary posted as a PR comment and the plan file stored as an artifact. Policy as code runs against the plan JSON. The pipeline authenticates with OIDC to a role that is read-only plus state lock permissions, so a malicious PR cannot apply.",
          "On merge to main: re-plan or reuse the reviewed plan, require a manual approval for production through a protected environment, then apply with a separate, more privileged role that only the main branch can assume. Applies are serialised per stack with a concurrency group so two merges cannot race. After apply, a smoke check, and the run is logged for audit.",
          "Separately, a scheduled drift detection job runs plan -detailed-exitcode against every stack nightly and alerts on exit code 2. Teams can use Atlantis, HCP Terraform, Spacelift or env0 instead of hand-rolled workflows; the principles are the same: plan in PR, apply what was reviewed, least-privilege identities split between plan and apply, and nobody runs apply from a laptop against production."
        ],
        code: {
          lang: "yaml",
          src: [
            "permissions:",
            "  id-token: write",
            "  contents: read",
            "concurrency:",
            "  group: tf-prod-network",
            "  cancel-in-progress: false",
            "jobs:",
            "  apply:",
            "    environment: production   # required reviewers",
            "    steps:",
            "      - uses: aws-actions/configure-aws-credentials@v4",
            "        with:",
            "          role-to-assume: arn:aws:iam::111122223333:role/tf-apply-prod",
            "          aws-region: eu-west-1"
          ]
        },
        followups: [
          "Why separate plan and apply roles?",
          "How do you stop a PR from exfiltrating secrets during plan?",
          "Apply before merge or after merge?"
        ]
      },
      {
        id: "terraform-policy-as-code",
        cat: "Testing, CI/CD and policy",
        level: "M",
        q: "How do you enforce guardrails on Terraform changes with policy as code?",
        a: [
          "I evaluate the plan, not just the source, because the plan has resolved values: the actual instance type, the actual CIDR in an ingress rule. terraform show -json produces the plan JSON and I run OPA with conftest, or Sentinel or OPA policies in HCP Terraform, or Checkov's plan scanning. Typical policies: no 0.0.0.0/0 on SSH, encryption required on storage, mandatory tags, allowed regions and instance families, no deletion of resources tagged critical.",
          "Policies get severity levels: hard fail for security, soft fail with override and justification for cost or convention. They live in their own repo with tests, so changing a rule is reviewed like code.",
          "Policy in CI is one layer. The cloud-side layer is what catches clickops and other tools: AWS SCPs and Config rules, Azure Policy, GCP organisation policies. Defence in depth means a change that bypasses the pipeline still hits a wall."
        ],
        code: {
          lang: "bash",
          src: [
            "terraform plan -out=tfplan && terraform show -json tfplan > plan.json",
            "conftest test plan.json --policy policy/"
          ]
        },
        followups: [
          "Why check the plan JSON instead of the HCL?",
          "How do you handle a legitimate exception to a policy?"
        ]
      },
      // ===================== Scenarios =====================
      {
        id: "terraform-scenario-stuck-lock",
        cat: "Scenarios",
        level: "M",
        q: "A pipeline fails with 'Error acquiring the state lock'. What do you do?",
        a: [
          "First I read the lock info in the error: the lock ID, who, which operation and when. Then I find out whether that run is genuinely still going: check the CI system for an in-progress job on that stack, ask the person named. If something is actually applying, the right move is to wait. Forcing the lock while an apply is writing is how state gets corrupted.",
          "If the holder is dead, for example a runner was killed mid-apply or someone closed their laptop, I take a backup with terraform state pull, then terraform force-unlock with the lock ID. With S3 lockfile locking that removes the .tflock object; with the DynamoDB style it deletes the item. Then I run a plan, because an interrupted apply may have created resources that never got recorded, and those show up as conflicts or need importing.",
          "Afterwards I fix the cause: concurrency groups so runs on the same stack queue instead of colliding, job timeouts that are longer than the slowest apply, and a rule that humans do not apply to stacks the pipeline owns."
        ],
        code: {
          lang: "bash",
          src: [
            "terraform state pull > backup-$(date +%s).tfstate",
            "terraform force-unlock 6c1d2f9e-0000-4b2a-9d2e-123456789abc",
            "terraform plan   # look for half-created resources"
          ]
        },
        followups: [
          "What could go wrong if you force-unlock while an apply is running?",
          "How do you find resources created by an apply that crashed before writing state?"
        ]
      },
      {
        id: "terraform-scenario-unexpected-replace",
        cat: "Scenarios",
        level: "H",
        q: "A plan for a small change shows the production database will be destroyed and recreated. How do you investigate?",
        a: [
          "Stop, do not apply. In the plan I look for the line marked 'forces replacement' to find which attribute triggers it. Common causes: someone changed an immutable argument (engine, identifier, availability zone, KMS key, subnet group), a module refactor changed the resource address so Terraform sees a delete plus a create, a for_each key or count index shifted, a provider upgrade changed how an attribute is normalised, or a value became unknown at plan time and the provider conservatively plans a replace.",
          "Fixes depend on the cause. Address changes get a moved block. Index shifts mean moving to for_each with stable keys. A spurious diff from normalisation gets a narrow ignore_changes or matching the canonical format. If the change truly requires replacement, it becomes a planned migration (snapshot, restore to new, cut over) rather than a Terraform apply.",
          "Then I add guardrails: prevent_destroy and the provider's own deletion_protection on the database, a policy check that fails any plan with a delete action on resources tagged critical, and plan review that highlights replacements, for example by grepping the plan JSON for delete actions."
        ],
        code: {
          lang: "bash",
          src: [
            "terraform plan -out=tfplan",
            "terraform show -json tfplan | jq -r '.resource_changes[] | select(.change.actions | index(\"delete\")) | .address'"
          ]
        },
        followups: [
          "What is the difference between deletion_protection and prevent_destroy?",
          "How would you change an immutable attribute on a live database safely?"
        ]
      },
      {
        id: "terraform-scenario-console-change",
        cat: "Scenarios",
        level: "M",
        q: "Someone changed a security group in the console during an incident. Now the plan wants to revert it. What do you do?",
        a: [
          "That is drift, and the first question is whether the console change should stay. During an incident it often should: someone opened a port to restore service. So I do not just apply and silently revert it; I talk to whoever made the change and decide which is correct.",
          "If the change is right, I codify it: update the HCL so plan shows no changes, and merge that through the normal review. If it was a mistake, the pipeline apply reverts it. terraform plan -refresh-only shows exactly what drifted without proposing changes to infrastructure, which is useful to document what happened.",
          "To reduce recurrence: nightly drift detection so we hear about it the same day, read-only console access for most people with break-glass roles that are logged and alerted, and a post-incident action that every manual change gets codified within a day. AWS Config or Azure activity log alerts can flag changes to resources tagged as Terraform-managed."
        ],
        followups: [
          "What does terraform apply -refresh-only actually change?",
          "How do you build a break-glass process that people actually follow?"
        ]
      },
      {
        id: "terraform-scenario-split-state",
        cat: "Scenarios",
        level: "H",
        q: "You inherit a monolithic state with 2,000 resources and 20-minute plans. How do you split it without downtime?",
        a: [
          "I first decide the target layout (network, platform, data, per service) and the order, starting with the least coupled pieces. Then I freeze applies on the monolith for the migration window and back up its state.",
          "For each slice I create the new root with a new backend key, copy the relevant HCL across, and adopt the resources there with import blocks. Then in the monolith I replace those blocks with removed blocks using destroy = false, so it forgets them without deleting anything. Both plans must show only imports and forgets, zero changes to infrastructure, before either is applied. Older approaches use terraform state mv -state-out between two local state files, which works but is imperative and error prone.",
          "Cross-references that used to be direct become outputs or data source lookups. I do it in small batches, verifying zero-diff plans after each, and keep the monolith pipeline locked until the move is done. Once finished, each new stack gets its own pipeline and least-privilege role, which is where most of the long-term value comes from."
        ],
        steps: [
          "Pick the target layout and the order; start with leaf resources.",
          "Freeze applies and back up the monolith state with terraform state pull.",
          "Create the new stack with its own backend key and copy the HCL.",
          "Add import blocks in the new stack and removed blocks (destroy = false) in the monolith.",
          "Confirm both plans show zero infrastructure changes, then apply new stack first, then monolith.",
          "Replace direct references with data sources or outputs; repeat per slice."
        ],
        followups: [
          "Which order do you apply: the new stack or the monolith first, and why?",
          "How do you find all the references to a resource you are moving?"
        ]
      },
      {
        id: "terraform-scenario-drift-in-ci",
        cat: "Scenarios",
        level: "M",
        q: "Plans show a diff on every run even though nobody changed anything. What is going on?",
        a: [
          "A perpetual diff is usually one of a few things. Another controller owns the attribute: autoscaling changes desired count, an operator adds tags, AWS adds default tags. Normalisation: I wrote a JSON policy one way and the API returns it reordered or with different whitespace, so I use jsonencode or the aws_iam_policy_document data source. Or a value is computed from something non-deterministic, such as timestamp() or a data source that returns items in a different order.",
          "I read the diff carefully, attribute by attribute, and check which side is changing. For a second controller I use ignore_changes on that one attribute or stop managing it in Terraform. For ordering issues I sort or use sets. For default tags I configure default_tags on the provider so both sides agree.",
          "It matters because noisy plans train reviewers to ignore diffs, and the one real dangerous change then gets approved without anyone reading it."
        ],
        followups: [
          "Why is timestamp() in a tag a bad idea?",
          "How does the AWS provider default_tags feature interact with resource tags?"
        ]
      },
      {
        id: "terraform-dependencies",
        cat: "Workflow and lifecycle",
        level: "E",
        q: "How does Terraform figure out the order to create things, and when do you need depends_on?",
        a: [
          "Terraform builds a dependency graph from references. If a subnet references aws_vpc.main.id, the VPC must exist first. Anything without a path between them can run in parallel. On destroy the graph is walked in reverse.",
          "depends_on is for hidden dependencies the graph cannot see, such as an IAM policy attachment that must exist before a Lambda or EKS node group can use the role, even though the resource only references the role ARN. I use it sparingly, because depends_on on a module or a data source makes Terraform defer reads until apply, which turns many values into unknowns and can cause unnecessary replacements.",
          "terraform graph outputs the graph in DOT format if I need to debug a cycle error. Cycles usually come from two resources referencing each other, like two security groups allowing each other inline; the fix is separate rule resources."
        ],
        followups: [
          "Why does depends_on on a data source cause problems?",
          "How do you break a dependency cycle between two security groups?"
        ]
      },
      {
        id: "terraform-scenario-provider-auth-ci",
        cat: "Scenarios",
        level: "E",
        q: "Plan works on your laptop but fails in CI with 'No valid credential sources found'. How do you troubleshoot?",
        a: [
          "Locally I am picking up credentials from my SSO session or a profile in ~/.aws/config; CI has none of that. So I check how the pipeline is meant to authenticate. With GitHub Actions and OIDC, the workflow needs permissions id-token: write, the configure-aws-credentials step must run before Terraform, and the IAM role's trust policy must accept the token's audience and subject (repo, branch or environment).",
          "Common mistakes: the provider block has profile = \"dev\" hard-coded, which does not exist in CI; the job runs on a pull_request from a fork where OIDC tokens are not issued; the trust policy subject says refs/heads/main but the job runs in an environment, which changes the sub claim; or the backend is configured with a different role or region than the provider.",
          "I debug with aws sts get-caller-identity as a step right before terraform init, and remove profile settings from code in favour of environment-provided credentials."
        ],
        followups: [
          "How does the sub claim change when a job uses a GitHub environment?",
          "Why use OIDC instead of storing access keys as secrets?"
        ]
      },
      {
        id: "terraform-data-sources-vs-resources",
        cat: "Modules and code structure",
        level: "E",
        q: "What is the difference between a resource and a data source, and what about locals, variables and outputs?",
        a: [
          "A resource is something Terraform manages: it creates, updates and deletes it and tracks it in state. A data source only reads something that exists, managed elsewhere or by another stack, like the latest AMI, an existing VPC, or the current account ID. Data sources are read during plan when their inputs are known.",
          "Variables are the inputs to a module, ideally typed and validated. Locals are named expressions inside a module, useful for computing a name prefix or merging tag maps once. Outputs are the module's return values, consumed by a parent module or by other tooling through terraform output -json.",
          "A common mistake is using a data source to look up something the same configuration creates. That creates ordering problems; just reference the resource directly."
        ],
        followups: [
          "When is a data source read during apply instead of plan?",
          "How would you share a VPC ID between two stacks?"
        ]
      }
    ]
  },
  {
    id: "aws",
    title: "AWS",
    blurb: "IAM and multi-account guardrails, VPC networking, compute and containers (EC2, ECS, EKS, Lambda), storage and databases, operations and cost, plus the classic access-denied, no-internet and 502 incidents.",
    items: [
      // ===================== IAM and accounts =====================
      {
        id: "aws-iam-policy-evaluation",
        cat: "IAM and accounts",
        level: "M",
        q: "How does AWS decide whether a request is allowed? Walk me through policy evaluation.",
        a: [
          "Everything starts as an implicit deny. Then AWS gathers every applicable policy: SCPs and RCPs from Organizations, the resource-based policy, identity-based policies on the user or role, the permission boundary, and session policies if it is an assumed-role session. An explicit Deny anywhere wins, full stop.",
          "For an Allow to take effect, each guardrail layer that applies must also allow it: the SCPs on the account, the permission boundary if one is set, and the session policy if one is passed. Then the identity policy or the resource policy must grant it. Within the same account, either an identity policy or a resource policy granting access is enough; across accounts, both sides must allow it, the caller's identity policy and the resource policy on the target.",
          "So when debugging I ask in order: is there an explicit deny (SCP, bucket policy, VPC endpoint policy, KMS key policy), does every guardrail allow it, and does something actually grant it. The IAM policy simulator and the encoded authorization message (aws sts decode-authorization-message) help, and CloudTrail tells me exactly which principal and action failed."
        ],
        followups: [
          "Can an SCP grant permissions?",
          "Why does cross-account S3 access need both a bucket policy and an IAM policy?",
          "Where do KMS key policies fit in?"
        ]
      },
      {
        id: "aws-least-privilege-boundaries",
        cat: "IAM and accounts",
        level: "M",
        q: "How do you implement least privilege in practice, and what are permission boundaries for?",
        a: [
          "Least privilege is a process, not a first draft. I start from AWS managed or broader policies in dev, then use IAM Access Analyzer's policy generation from CloudTrail activity and last-accessed data to tighten to what is actually used. I scope by resource ARN and use conditions like aws:ResourceTag, aws:SourceVpce or aws:PrincipalOrgID rather than Resource *. Humans get roles through IAM Identity Center with permission sets, never long-lived IAM users with access keys.",
          "Permission boundaries solve delegation. If I want app teams to create IAM roles for their Lambdas without being able to escalate to admin, I let them call iam:CreateRole only when they attach a specific boundary policy. The effective permissions of any role they create are the intersection of its policies and the boundary, so they cannot create anything more powerful than the boundary allows.",
          "SCPs are the account-level ceiling and boundaries are the per-principal ceiling; neither grants anything. I use SCPs for org-wide rules (deny leaving the organization, deny disabling CloudTrail, restrict regions) and boundaries for self-service IAM within an account."
        ],
        code: {
          lang: "json",
          src: [
            "{",
            "  \"Effect\": \"Allow\",",
            "  \"Action\": [\"iam:CreateRole\", \"iam:PutRolePolicy\", \"iam:AttachRolePolicy\"],",
            "  \"Resource\": \"arn:aws:iam::*:role/app-*\",",
            "  \"Condition\": {",
            "    \"StringEquals\": { \"iam:PermissionsBoundary\": \"arn:aws:iam::111122223333:policy/app-boundary\" }",
            "  }",
            "}"
          ]
        },
        followups: [
          "How do you stop a team removing the boundary from a role after creating it?",
          "What does Access Analyzer find besides unused permissions?"
        ]
      },
      {
        id: "aws-sts-assumerole-oidc",
        cat: "IAM and accounts",
        level: "M",
        q: "Explain AssumeRole and how a CI system like GitHub Actions gets AWS credentials without stored keys.",
        a: [
          "A role has two policies: a trust policy saying who may assume it, and permission policies saying what it can do. sts:AssumeRole returns temporary credentials (access key, secret, session token) valid for a configured duration, typically an hour. Cross-account access works by the target account's role trusting the source account or a specific role there.",
          "For CI I use OIDC federation. I create an IAM OIDC identity provider for token.actions.githubusercontent.com, and a role whose trust policy allows sts:AssumeRoleWithWebIdentity when the token's aud is sts.amazonaws.com and the sub matches a specific repo and branch or environment. The workflow requests a signed JWT from GitHub, exchanges it with STS, and gets short-lived credentials. Nothing secret is stored in GitHub.",
          "The critical detail is the sub condition. A trust policy that only checks the audience, or uses a wildcard like repo:my-org/*, lets any repo or any branch, including a pull request branch, assume a production role. I pin it to repo:org/repo:environment:production for apply roles."
        ],
        code: {
          lang: "json",
          src: [
            "\"Condition\": {",
            "  \"StringEquals\": {",
            "    \"token.actions.githubusercontent.com:aud\": \"sts.amazonaws.com\",",
            "    \"token.actions.githubusercontent.com:sub\": \"repo:acme/infra:environment:production\"",
            "  }",
            "}"
          ]
        },
        followups: [
          "What is an external ID and when do you need it?",
          "How do role chaining limits affect session duration?"
        ]
      },
      {
        id: "aws-organizations-multi-account",
        cat: "IAM and accounts",
        level: "H",
        q: "How would you structure a multi-account AWS setup for a growing company?",
        a: [
          "AWS Organizations with a small management account that runs nothing except billing and org administration. Under it, OUs: Security (log archive and security tooling accounts), Infrastructure (shared networking with Transit Gateway, shared services like CI runners), Workloads split into Prod and NonProd OUs, Sandbox for experiments with budgets, and Suspended for accounts being closed. Each workload gets separate accounts per environment, so the account is the blast radius and the billing boundary.",
          "Control Tower or a landing zone tool (Account Factory, or Terraform with account vending) creates accounts with a baseline: organization CloudTrail to the log archive, AWS Config, GuardDuty and Security Hub delegated to the security account, IAM Identity Center for human access, and default VPCs removed. SCPs on OUs enforce the non-negotiables: no leaving the org, no disabling logging, region restrictions, deny root user actions. Newer resource control policies let me also set a ceiling on what resources accept, like denying access from principals outside the org.",
          "Trade-offs: more accounts means more cross-account wiring (networking, IAM, DNS) and you need automation from day one. But it is far easier than untangling a single shared account later, and quotas, cost allocation and incident containment all become simpler."
        ],
        followups: [
          "What belongs in the management account and what never should?",
          "How do you give developers access to 50 accounts?",
          "How do you handle shared networking across accounts?"
        ]
      },
      // ===================== Networking =====================
      {
        id: "aws-vpc-design",
        cat: "Networking",
        level: "M",
        q: "Design a production VPC. What subnets, routing and sizing do you choose?",
        a: [
          "I plan CIDRs at the organization level first, often with IPAM, so VPCs never overlap and can be connected later. A /16 per environment VPC is common, and for EKS I size generously because pods consume VPC IPs with the default VPC CNI, or I add a secondary CIDR from 100.64.0.0/10 for pods.",
          "Three AZs, each with a public subnet (only load balancers and NAT gateways), a private subnet for workloads, and an isolated or data subnet for databases with no route to the internet. Public subnets route 0.0.0.0/0 to the internet gateway. Private subnets route 0.0.0.0/0 to a NAT gateway in the same AZ, so an AZ failure does not take out egress for the others. Data subnets route only locally and via endpoints.",
          "Then gateway endpoints for S3 and DynamoDB (free, and they cut NAT data charges), interface endpoints for things like ECR, STS, Secrets Manager and CloudWatch Logs where traffic volume or a no-internet requirement justifies them, flow logs to S3 or CloudWatch, and connectivity to other VPCs through Transit Gateway rather than a mesh of peerings."
        ],
        followups: [
          "One NAT gateway or one per AZ, and what does each cost you?",
          "How do you handle IP exhaustion on EKS?",
          "Why keep databases in separate subnets?"
        ]
      },
      {
        id: "aws-sg-vs-nacl",
        cat: "Networking",
        level: "E",
        q: "What is the difference between security groups and network ACLs?",
        a: [
          "Security groups attach to ENIs, so they apply per instance, task, pod or load balancer. They are stateful: if inbound traffic is allowed, the reply is allowed automatically. They only have allow rules, and a rule can reference another security group as the source, which is the cleanest way to say 'the app tier may reach the database tier' without hard-coding IPs.",
          "NACLs attach to subnets, are stateless, have numbered allow and deny rules evaluated in order, and apply to all traffic crossing the subnet boundary. Because they are stateless, you must allow the return traffic explicitly, including the ephemeral port range 1024-65535, which is the classic way people break things with NACLs.",
          "In practice I do almost everything with security groups and leave NACLs at the default allow, using them only for coarse subnet-level denies such as blocking a known bad CIDR or enforcing that the data subnets never talk to the public ones."
        ],
        followups: [
          "Why do security group references not work across peered VPCs in some cases?",
          "Traffic is allowed by the SG but still fails. What NACL rule would you check?"
        ]
      },
      {
        id: "aws-vpc-endpoints",
        cat: "Networking",
        level: "M",
        q: "What are gateway and interface VPC endpoints, and what is PrivateLink?",
        a: [
          "Gateway endpoints exist only for S3 and DynamoDB. They are entries in route tables that send traffic for those services' prefix lists to the endpoint instead of the NAT or IGW. They are free, which makes them the first cost optimisation in any VPC with heavy S3 traffic.",
          "Interface endpoints are ENIs with private IPs in your subnets for a specific service, such as ECR, STS, SSM or Secrets Manager. With private DNS enabled, the normal service hostname resolves to those private IPs, so SDKs work unchanged. They cost per hour per AZ plus per GB, so I add them where I need no-internet subnets or where traffic is high. PrivateLink is the underlying technology, and I can also expose my own service behind an NLB to consumers in other VPCs or accounts without peering.",
          "Both kinds support endpoint policies, and bucket policies can require aws:SourceVpce, which is a strong control: the data can only be read through our network."
        ],
        followups: [
          "Which endpoints does a private EKS cluster with no NAT need?",
          "How do endpoint policies interact with IAM policies?"
        ]
      },
      {
        id: "aws-transit-gateway",
        cat: "Networking",
        level: "H",
        q: "When would you use VPC peering, Transit Gateway or PrivateLink to connect networks?",
        a: [
          "Peering is a one-to-one, non-transitive link. It has no hourly cost and no bandwidth bottleneck, so it is great for a few VPCs, but with N VPCs a full mesh needs N times N minus 1 over 2 peerings and route entries, which becomes unmanageable quickly.",
          "Transit Gateway is a regional hub: VPCs, VPNs and Direct Connect attach to it, and TGW route tables control who can reach whom. I use separate route tables to keep prod and non-prod isolated while both reach shared services, and to send egress or east-west traffic through an inspection VPC with Network Firewall. It costs per attachment-hour and per GB processed, so heavy data paths between two VPCs can be cheaper on a direct peering.",
          "PrivateLink is for exposing a specific service rather than joining networks. Consumers get an endpoint in their own VPC, CIDRs can overlap, and the provider never sees the consumer's network. That is my choice for a platform API consumed by many teams or for SaaS. VPC Lattice is another option for service-to-service connectivity across accounts with auth policies built in."
        ],
        followups: [
          "How do you centralise egress through one NAT VPC?",
          "Two VPCs have overlapping CIDRs. How can they communicate?"
        ]
      },
      {
        id: "aws-route53",
        cat: "Networking",
        level: "M",
        q: "How do you use Route 53 for failover and for private DNS?",
        a: [
          "For public names, alias records point at AWS resources like ALBs and CloudFront at no query cost and work at the zone apex. Routing policies give me weighted (canary between two stacks), latency-based, geolocation, and failover. Failover uses health checks: a primary record with a health check and a secondary that is served when the primary is unhealthy. TTLs matter; a 300-second TTL means clients may keep using a dead endpoint for minutes.",
          "Private hosted zones are associated with one or more VPCs and resolve only inside them, which is how I give internal services names like db.internal.acme. Across accounts I associate the zone with VPCs in other accounts or share Resolver rules via RAM. For hybrid DNS, Route 53 Resolver inbound endpoints let on-prem resolve AWS names and outbound endpoints with forwarding rules let VPCs resolve on-prem domains.",
          "For DR, Route 53's data plane is highly available, but changing records is a control plane action in a single region, so failover designs should rely on health checks flipping automatically rather than someone editing records during a regional outage. Application Recovery Controller adds routing controls for that."
        ],
        followups: [
          "Why use an alias record instead of a CNAME?",
          "What does evaluate target health do?"
        ]
      },
      // ===================== Compute and containers =====================
      {
        id: "aws-alb-vs-nlb",
        cat: "Compute and containers",
        level: "E",
        q: "ALB or NLB? How do you choose, and how do they fit with Auto Scaling groups?",
        a: [
          "An ALB is layer 7: HTTP and HTTPS, path and host routing, header rules, redirects, OIDC authentication, WAF integration, gRPC and WebSockets. An NLB is layer 4: TCP, UDP and TLS, very high throughput, static IPs per AZ or Elastic IPs, preserves client source IP, and it is what PrivateLink services sit behind. I choose ALB for web apps and APIs, NLB for non-HTTP protocols, extreme connection counts, or when a partner needs to allowlist fixed IPs.",
          "Both front target groups. An Auto Scaling group registers its instances in the target group, and with ELB health checks enabled on the ASG, an instance failing the load balancer health check gets replaced rather than just taken out of rotation. Scaling policies are usually target tracking on CPU or ALB request count per target.",
          "Details that come up in practice: deregistration delay (connection draining) should match how long requests take, the health check path should be cheap but meaningful, and cross-zone load balancing is on by default for ALB but off by default for NLB, which can cause uneven load if AZs have different target counts."
        ],
        followups: [
          "How would you do a blue/green deployment with an ALB?",
          "Why might an NLB show uneven traffic across targets?"
        ]
      },
      {
        id: "aws-ecs-vs-eks",
        cat: "Compute and containers",
        level: "M",
        q: "ECS or EKS? How do you decide?",
        a: [
          "ECS is AWS-native and simpler: task definitions, services, deep integration with IAM task roles, ALB, CloudWatch and Fargate, and no control plane fee. A small team shipping a handful of services can run ECS on Fargate with almost no platform work. EKS gives you real Kubernetes: the ecosystem (Helm, operators, Argo CD, Karpenter, service meshes), portability of skills and manifests, and the extensibility to build an internal platform, at the cost of more moving parts, version upgrades every year or so, and a per-cluster fee.",
          "I pick ECS when the organization is all-in on AWS, the workloads are standard web services and workers, and there is no platform team. I pick EKS when there is a platform team, the company already knows Kubernetes, needs operators or multi-cloud consistency, or runs workloads like batch and ML that benefit from the Kubernetes scheduler ecosystem.",
          "Fargate is orthogonal: both ECS and EKS can run on it. On EKS, Fargate has limits (no DaemonSets, no GPUs) so most teams use EC2 nodes with Karpenter or EKS Auto Mode, which hands node management to AWS."
        ],
        followups: [
          "What does EKS Auto Mode manage for you?",
          "How would you migrate from ECS to EKS without downtime?"
        ]
      },
      {
        id: "aws-eks-irsa-vs-pod-identity",
        cat: "Compute and containers",
        level: "H",
        q: "How do pods on EKS get AWS permissions? Compare IRSA and EKS Pod Identity.",
        a: [
          "Never through the node role; that gives every pod on the node the same permissions. With IRSA, the cluster's OIDC issuer is registered as an IAM identity provider, a role's trust policy allows AssumeRoleWithWebIdentity for a specific namespace and service account sub, and the service account is annotated with the role ARN. A webhook injects a projected token and environment variables, and the SDK exchanges the token with STS.",
          "EKS Pod Identity, introduced in late 2023, simplifies this. You install the Pod Identity Agent add-on, the role trusts the service principal pods.eks.amazonaws.com, and you create a pod identity association mapping namespace plus service account to the role through the EKS API. No per-cluster OIDC provider, no trust policy editing per cluster, and the same role can be reused across clusters. It also attaches session tags like cluster name and namespace, which enables attribute-based access control.",
          "For new clusters I default to Pod Identity. IRSA is still needed in some cases: workloads on Fargate, clusters outside EKS, and some add-ons or SDK versions that predate Pod Identity support. Either way, one service account per workload and one role per service account."
        ],
        code: {
          lang: "bash",
          src: [
            "aws eks create-addon --cluster-name prod --addon-name eks-pod-identity-agent",
            "aws eks create-pod-identity-association --cluster-name prod \\",
            "  --namespace payments --service-account payments-api \\",
            "  --role-arn arn:aws:iam::111122223333:role/payments-api"
          ]
        },
        followups: [
          "How do you stop pods from reaching the instance metadata service and stealing the node role?",
          "How do you debug a pod that still gets the node role's identity?"
        ]
      },
      {
        id: "aws-lambda-design",
        cat: "Compute and containers",
        level: "M",
        q: "When is Lambda a good fit, and what are the operational gotchas?",
        a: [
          "Lambda fits event-driven and spiky work: S3 or SQS processing, EventBridge schedules, API backends with variable traffic, glue between services. You pay per request and duration, scale to zero, and never patch an OS. It is a poor fit for long jobs (15-minute max), steady high-throughput services where containers are cheaper, or things needing persistent connections.",
          "Gotchas I have hit: cold starts (mitigated with smaller packages, SnapStart for Java and some other runtimes, or provisioned concurrency for latency-sensitive paths); concurrency limits, both the account-level limit and reserved concurrency, which can throttle a whole account if one function floods; database connection storms, solved with RDS Proxy; and VPC-attached functions needing NAT or endpoints to reach AWS APIs.",
          "With SQS triggers, I set a dead-letter queue, a visibility timeout longer than the function timeout, and report partial batch failures so one bad message does not make the whole batch retry. Idempotency matters because delivery is at least once."
        ],
        followups: [
          "How do you limit a function so it cannot starve others of concurrency?",
          "Lambda or Fargate for a 30-minute nightly job?"
        ]
      },
      // ===================== Storage and databases =====================
      {
        id: "aws-s3-security",
        cat: "Storage and databases",
        level: "M",
        q: "How do you secure S3 buckets, and what does the S3 consistency model look like today?",
        a: [
          "Block Public Access at the account level, and on each bucket. Object Ownership set to bucket owner enforced, which disables ACLs so access is only via policies. Default encryption is SSE-S3 on all new objects; for sensitive data I use SSE-KMS with a customer managed key and S3 Bucket Keys to cut KMS request costs. Bucket policies deny non-TLS requests (aws:SecureTransport false), and for internal data can restrict access to our VPC endpoints or our organization with aws:PrincipalOrgID.",
          "Versioning plus lifecycle rules protect against deletes and control cost: transition to Infrequent Access or Glacier tiers, expire noncurrent versions after N days, abort incomplete multipart uploads. Object Lock in compliance mode for backups that must be immutable, and replication to another region or account for DR. Access logging or CloudTrail data events for audit, and Macie if we need to find sensitive data.",
          "On consistency: since December 2020 S3 provides strong read-after-write consistency for all PUTs, DELETEs and LIST operations, so the old eventual consistency caveats no longer apply. What is still not atomic is coordination between writers; for that, S3 now supports conditional writes, which is what Terraform's S3 lockfile relies on."
        ],
        followups: [
          "How do you give another account read access to one prefix?",
          "When is Intelligent-Tiering worth it?"
        ]
      },
      {
        id: "aws-rds-aurora-ha",
        cat: "Storage and databases",
        level: "M",
        q: "Explain high availability and backups for RDS and Aurora.",
        a: [
          "RDS Multi-AZ keeps a synchronous standby in another AZ; on failure, AWS flips the DNS endpoint to the standby, typically in a minute or two. The standby does not serve reads in the classic setup. The newer Multi-AZ DB cluster option has two readable standbys and faster failover. Read replicas are separate, asynchronous, for read scaling or cross-region DR, and can be promoted manually.",
          "Aurora separates compute from storage. Storage is replicated six ways across three AZs, and replicas share it, so up to 15 low-lag readers and failover to a replica usually in well under a minute. Aurora Global Database replicates storage to other regions with typically sub-second lag for regional DR. Aurora Serverless v2 scales capacity in fine increments for spiky workloads.",
          "Backups: automated backups with point-in-time restore inside the retention window (up to 35 days), manual snapshots kept until deleted, copied to another region or account with AWS Backup for ransomware protection. Restores always create a new instance, so the runbook includes repointing the application. I test restores regularly, because an untested backup is a hope, not a plan."
        ],
        followups: [
          "What does the application need to do to survive a failover?",
          "How do you upgrade a major engine version with minimal downtime?"
        ]
      },
      {
        id: "aws-kms-secrets",
        cat: "Storage and databases",
        level: "M",
        q: "How do KMS and Secrets Manager work, and how do you choose between Secrets Manager and Parameter Store?",
        a: [
          "KMS holds keys that never leave the service. Services use envelope encryption: KMS generates a data key, the data is encrypted with it locally, and the data key is stored encrypted alongside. Customer managed keys give me a key policy (the primary access control; IAM alone is not enough unless the key policy delegates to the account), rotation, cross-account grants, and CloudTrail records of every use. Multi-region keys help for DR.",
          "Secrets Manager stores secrets encrypted with KMS, has built-in rotation via Lambda (native for RDS, Redshift and DocumentDB), cross-region replication, and resource policies for cross-account access. It costs per secret per month. SSM Parameter Store SecureString is cheaper (standard parameters are free) and fine for config and static secrets, but has no built-in rotation.",
          "My rule: Secrets Manager for credentials that should rotate, Parameter Store for configuration and non-rotating values. Workloads read them at runtime with their role, for example through the ECS secrets integration or External Secrets Operator on EKS, rather than having secrets baked into images or Terraform state."
        ],
        followups: [
          "Why does a role with kms:Decrypt still get AccessDenied?",
          "How does rotation avoid breaking running applications?"
        ]
      },
      // ===================== Operations, cost and resilience =====================
      {
        id: "aws-cloudwatch-observability",
        cat: "Operations, cost and resilience",
        level: "E",
        q: "What do you use CloudWatch for, and where does it fall short?",
        a: [
          "Metrics from every AWS service, plus custom metrics and the embedded metric format for emitting metrics from logs. Alarms on those metrics, composite alarms to reduce noise, and actions to SNS, Auto Scaling or Systems Manager. Logs with retention set per log group (the default is never expire, which quietly costs money), Logs Insights for queries, metric filters and subscription filters to stream logs elsewhere. Container Insights for ECS and EKS, X-Ray or Application Signals for traces.",
          "Where it falls short: cross-account and multi-cloud views are clunky without observability access setup, high-cardinality custom metrics get expensive fast, and dashboards are less flexible than Grafana. Many teams keep CloudWatch for AWS service metrics and alarms, and ship application telemetry via OpenTelemetry to Prometheus, Grafana or a vendor.",
          "Cost tips: set log retention, avoid debug logging in prod, use the Infrequent Access log class for logs you rarely query, and watch custom metric dimensions."
        ],
        followups: [
          "How do you alert on an error rate rather than an error count?",
          "How do you centralise logs from 30 accounts?"
        ]
      },
      {
        id: "aws-cost-optimisation",
        cat: "Operations, cost and resilience",
        level: "M",
        q: "The AWS bill grew 40 percent in three months. How do you find and fix the causes?",
        a: [
          "First visibility: Cost Explorer grouped by service, account and usage type, filtered by cost allocation tags, and the Cost and Usage Report into Athena for line-item detail. I look for the biggest movers, not the long tail. Usual suspects: NAT gateway data processing, inter-AZ and internet data transfer, CloudWatch Logs ingestion, idle or oversized instances, unattached EBS volumes and old snapshots, and dev environments running 24/7.",
          "Then fixes by type. Rightsizing with Compute Optimizer. Graviton instances for typically better price-performance. Spot for stateless and batch, with Karpenter or mixed instance ASGs. Savings Plans for steady baseline compute, sized from actual usage, not guesses. Gateway endpoints for S3 to bypass NAT. Schedules to stop non-prod at night. Storage lifecycle policies and gp3 instead of gp2.",
          "Then make it stick: budgets and anomaly detection alerts per account, mandatory tags enforced by policy, showback reports per team, and cost reviewed in architecture decisions. Without ownership, savings drift back within a quarter."
        ],
        followups: [
          "Savings Plans or Reserved Instances?",
          "How do you find what is generating NAT gateway traffic?"
        ]
      },
      {
        id: "aws-dr-strategies",
        cat: "Operations, cost and resilience",
        level: "H",
        q: "Explain the AWS disaster recovery strategies and how you would pick one.",
        a: [
          "The four standard ones, in order of cost and speed: backup and restore (backups copied to another region, rebuild with IaC on disaster; RTO in hours), pilot light (core data replicated live, like an Aurora Global Database or replicated S3, but compute off; RTO tens of minutes), warm standby (a scaled-down but running copy of the full stack in the DR region that you scale up; RTO minutes), and multi-site active-active (both regions serve traffic; near-zero RTO, highest cost and complexity, especially for writes).",
          "The choice comes from the business: RTO and RPO per service, cost of downtime, and regulatory needs. Most systems do not need active-active; a tier-one payment path might, an internal reporting tool gets backup and restore.",
          "What makes DR real is everything around it: infrastructure as code so the second region can be built, data replication monitored for lag, DNS or Global Accelerator failover that does not depend on the failed region's control plane, secrets and keys available in both regions, and game days where we actually fail over. Multi-AZ is high availability, not DR; it does not help if the region or the account is the problem, so cross-account backup copies matter too."
        ],
        followups: [
          "How do you handle writes in an active-active design?",
          "What is the difference between RTO and RPO, with an example?"
        ]
      },
      {
        id: "aws-ec2-basics",
        cat: "Compute and containers",
        level: "E",
        q: "How do you manage and access EC2 instances securely without SSH keys or bastions?",
        a: [
          "I use Systems Manager Session Manager. The instance runs the SSM agent (preinstalled on Amazon Linux and many AMIs) and has an instance profile with the AmazonSSMManagedInstanceCore policy, plus a route to SSM either through NAT or through the ssm, ssmmessages and ec2messages interface endpoints. Then aws ssm start-session gives a shell with IAM-based access control, no inbound ports, and sessions logged to S3 or CloudWatch.",
          "Instances should be cattle: built from a golden AMI (EC2 Image Builder or Packer), configured with user data or a launch template, in an Auto Scaling group even if the size is one, so a failed instance is replaced instead of nursed. Patching is via Patch Manager or by rolling new AMIs.",
          "I also enforce IMDSv2 (session-token based instance metadata), which blocks a class of SSRF attacks that could steal the instance role credentials, and I set the hop limit to 1 on nodes where containers should not reach the metadata service."
        ],
        followups: [
          "Session Manager stopped working on one instance. What do you check?",
          "Why does IMDSv2 help against SSRF?"
        ]
      },
      // ===================== Scenarios =====================
      {
        id: "aws-scenario-private-no-internet",
        cat: "Scenarios",
        level: "M",
        q: "An instance in a private subnet cannot reach the internet, for example yum update times out. How do you troubleshoot?",
        a: [
          "I walk the path outward. Route table of the instance's subnet: is there a 0.0.0.0/0 route to a NAT gateway, and is it the route table actually associated with that subnet, not the main table by accident? NAT gateway: does it exist, is it Available, and is it in a public subnet whose route table sends 0.0.0.0/0 to an internet gateway? A NAT gateway placed in a private subnet is a very common mistake. Does the NAT have an Elastic IP?",
          "Then filters: the instance's security group outbound rules (default allows all, but hardened groups may not allow 443), and NACLs on both the private and public subnet, remembering they are stateless so return traffic on ephemeral ports must be allowed. Then DNS: can it resolve the hostname at all? enableDnsSupport must be on for the VPC resolver.",
          "Tools: VPC Reachability Analyzer can trace from the instance ENI to the internet gateway and tell me which component blocks it, and VPC flow logs show whether packets leave and whether replies are REJECTed. If the goal is only reaching AWS services, the better fix may be endpoints instead of NAT."
        ],
        steps: [
          "Check the subnet's associated route table for 0.0.0.0/0 to a NAT gateway.",
          "Check the NAT gateway state, its EIP, and that its subnet routes to an IGW.",
          "Check security group egress and NACLs on both subnets including ephemeral ports.",
          "Check DNS resolution from the instance.",
          "Run Reachability Analyzer and read flow logs for REJECT records."
        ],
        code: {
          lang: "bash",
          src: [
            "aws ec2 describe-route-tables --filters Name=association.subnet-id,Values=subnet-0abc",
            "aws ec2 describe-nat-gateways --nat-gateway-ids nat-0123 --query 'NatGateways[0].[State,SubnetId]'",
            "curl -sv --max-time 5 https://aws.amazon.com -o /dev/null   # from the instance via SSM"
          ]
        },
        followups: [
          "How would you give the instance access to S3 without NAT at all?",
          "What would flow logs show if the NACL blocks the return traffic?"
        ]
      },
      {
        id: "aws-scenario-s3-access-denied",
        cat: "Scenarios",
        level: "H",
        q: "An application role gets AccessDenied reading from an S3 bucket even though its IAM policy allows s3:GetObject. What do you check?",
        a: [
          "S3 AccessDenied has many layers, so I go through them. First confirm the identity: is the app actually using the role I think (aws sts get-caller-identity from the workload)? On EKS, a misconfigured service account means the pod may be using the node role. Then the resource in the policy: GetObject needs the object ARN, bucket/* not just the bucket ARN, and ListBucket needs the bucket ARN; a missing ListBucket turns a 404 into a 403.",
          "Then explicit denies: the bucket policy (deny unless aws:SourceVpce, deny non-TLS, deny outside the org), the VPC endpoint policy if traffic goes through a gateway endpoint, SCPs and RCPs on the account, and the role's permission boundary. Then encryption: if objects are SSE-KMS, the role also needs kms:Decrypt and the key policy must allow it, and cross-account KMS needs grants on both sides. Then ownership: in old buckets with ACLs, objects uploaded by another account may be owned by that account.",
          "CloudTrail is the fastest route: the event shows the principal, the action and sometimes which policy type denied it. Newer AccessDenied messages from S3 often say whether the deny came from an SCP, a resource policy, a boundary or a VPC endpoint policy. IAM Access Analyzer and the policy simulator help confirm the fix before deploying it."
        ],
        followups: [
          "Why does a missing s3:ListBucket return 403 instead of 404?",
          "How do you grant cross-account access to KMS-encrypted objects?"
        ]
      },
      {
        id: "aws-scenario-alb-502",
        cat: "Scenarios",
        level: "M",
        q: "Users are getting intermittent 502 Bad Gateway errors from an ALB. How do you debug it?",
        a: [
          "502 means the ALB got a bad or no response from the target, as opposed to 503 (no healthy targets) or 504 (timeout). I check CloudWatch metrics HTTPCode_ELB_502_Count versus HTTPCode_Target_5XX_Count, then enable ALB access logs, which record error_reason, target status code and processing times per request, to see which targets and what kind of failure.",
          "Classic causes: the target closes the connection while the ALB reuses it, because the app's keep-alive timeout is shorter than the ALB idle timeout (default 60 seconds); the fix is to set the app keep-alive longer than the ALB idle timeout, for example 65 seconds for Node or Gunicorn. Targets being killed mid-request during deploys or scale-in, fixed with deregistration delay, graceful shutdown and on EKS a preStop sleep so the pod stays alive until the ALB stops sending to it. Malformed responses: oversized headers, or the target speaking HTTP to an HTTPS target group or the reverse. A security group on the targets that does not allow the ALB's security group.",
          "Intermittent plus correlated with deploys points at shutdown handling; intermittent at steady state with low traffic points at keep-alive mismatch. Access logs usually settle it within minutes."
        ],
        followups: [
          "What is the difference between a 502, 503 and 504 from an ALB?",
          "Why does a preStop hook help on EKS behind an ALB?"
        ]
      },
      {
        id: "aws-scenario-eks-pod-ips",
        cat: "Scenarios",
        level: "H",
        q: "New pods on EKS are stuck in ContainerCreating with 'failed to assign an IP address to container'. What is happening?",
        a: [
          "With the default VPC CNI, every pod gets a real VPC IP from the node's subnet, and each instance type has a limit on ENIs and IPs per ENI. Either the subnet has run out of free IPs, or the node has hit its per-instance IP limit, or the CNI's warm pool cannot allocate fast enough.",
          "I check available IPs on the subnets (aws ec2 describe-subnets shows AvailableIpAddressCount), the aws-node DaemonSet logs on the affected node, and the node's max pods versus the instance type limits. Fixes: enable prefix delegation, which assigns /28 prefixes to ENIs and greatly increases pods per node; add a secondary CIDR from 100.64.0.0/10 with custom networking so pods use separate subnets; use larger subnets for new node groups; or tune WARM_IP_TARGET and MINIMUM_IP_TARGET so nodes do not hoard IPs.",
          "Longer term, IP planning for EKS needs to happen at VPC design time. Some teams also choose IPv6 clusters to avoid the problem entirely, if every dependency supports it."
        ],
        code: {
          lang: "bash",
          src: [
            "aws ec2 describe-subnets --subnet-ids subnet-0abc --query 'Subnets[].AvailableIpAddressCount'",
            "kubectl -n kube-system logs ds/aws-node -c aws-node --tail=50",
            "kubectl -n kube-system set env ds/aws-node ENABLE_PREFIX_DELEGATION=true"
          ]
        },
        followups: [
          "What does prefix delegation require from the subnet?",
          "How does max pods per node get calculated?"
        ]
      },
      {
        id: "aws-scenario-leaked-keys",
        cat: "Scenarios",
        level: "H",
        q: "An access key was committed to a public GitHub repo. Walk me through your response.",
        a: [
          "Contain first. Deactivate the key immediately (aws iam update-access-key --status Inactive), and if it belongs to a user with broad rights, attach a deny-all policy to that user while investigating. AWS and GitHub secret scanning may already have flagged it and AWS may have applied a quarantine policy, but I do not rely on that. Bots scan public repos within minutes, so assume it was used.",
          "Investigate: CloudTrail for every call made with that access key ID since it was committed, across all regions, looking for new IAM users, roles, keys, EC2 instances in unusual regions (crypto mining), changes to logging, and S3 data access. GuardDuty findings help. Remove anything the attacker created, rotate any secrets they could have read, and check billing for spikes.",
          "Then fix the root cause: delete the key, remove it from git history (but treat it as permanently exposed anyway), and replace long-lived keys with roles, SSO and OIDC so there are no static keys to leak. Add pre-commit secret scanning and an SCP denying iam:CreateAccessKey for users where possible."
        ],
        followups: [
          "Why is rewriting git history not sufficient?",
          "How do you find every action taken with a specific access key?"
        ]
      },
      {
        id: "aws-scenario-ecs-task-failing",
        cat: "Scenarios",
        level: "M",
        q: "An ECS service keeps stopping tasks and the deployment never stabilises. How do you troubleshoot?",
        a: [
          "Start with the stopped reason: aws ecs describe-tasks on a stopped task shows stoppedReason and the container exit codes. The common buckets are: CannotPullContainerError (no route to ECR from a private subnet, missing ECR permissions on the task execution role, or wrong image tag), ResourceInitializationError fetching secrets (execution role lacks secretsmanager:GetSecretValue or kms:Decrypt, or no endpoint or NAT to reach Secrets Manager), essential container exited (application crash; check the CloudWatch log group), and failing load balancer health checks.",
          "For health check failures I compare the health check path and port with what the app serves, check the target security group allows the ALB, and look at the health check grace period: if the app needs 60 seconds to warm up and the grace period is 0, ECS kills it before it is ready. The deployment circuit breaker with rollback enabled stops an endless loop and reverts to the last good task definition.",
          "A frequent mix-up is the two roles: the task execution role is used by the ECS agent to pull images and fetch secrets, the task role is what the application code uses to call AWS. Errors before the container starts point at the execution role."
        ],
        code: {
          lang: "bash",
          src: [
            "aws ecs list-tasks --cluster prod --service-name api --desired-status STOPPED",
            "aws ecs describe-tasks --cluster prod --tasks TASK_ARN --query 'tasks[].[stoppedReason,containers[].reason]'"
          ]
        },
        followups: [
          "What is the difference between the task role and the task execution role?",
          "How does the deployment circuit breaker decide to roll back?"
        ]
      },
      {
        id: "aws-shared-responsibility",
        cat: "IAM and accounts",
        level: "E",
        q: "Explain the shared responsibility model with a concrete example for EC2, RDS and Lambda.",
        a: [
          "AWS is responsible for security of the cloud: physical data centres, hardware, the hypervisor, and the managed service internals. I am responsible for security in the cloud: identity, data, network configuration and whatever runs on top. The split moves depending on how managed the service is.",
          "On EC2 I own the guest OS, patching, the software, security groups and IAM. On RDS, AWS patches the OS and database engine (within maintenance windows I choose), and I own network exposure, master credentials, encryption settings, parameter groups and backups retention. On Lambda AWS owns the runtime environment, and I own the code, its dependencies, its IAM role, and the event sources and data it touches.",
          "In every case IAM, data classification and encryption choices stay with the customer. That is why most real breaches on AWS are misconfiguration: public buckets, overly broad roles, leaked keys."
        ],
        followups: [
          "Who is responsible for patching an EKS worker node?",
          "Where does Fargate sit on that spectrum?"
        ]
      },
      {
        id: "aws-scenario-asg-scaling",
        cat: "Scenarios",
        level: "M",
        q: "Traffic spikes every morning and the service is slow for ten minutes until autoscaling catches up. How do you fix it?",
        a: [
          "The lag is detection plus launch plus warm-up: the metric has to breach for some periods, new instances boot, run user data, pass health checks and warm caches. I measure each part before changing anything.",
          "Options in order: scheduled scaling to raise minimum capacity before the known morning peak; predictive scaling, which learns the daily pattern and scales ahead of it; warm pools so pre-initialised stopped instances are ready to start in seconds; faster boot through baked AMIs instead of heavy user data; and a better scaling metric, such as ALB requests per target instead of CPU, which reacts sooner. On containers, the same ideas apply with HPA, Karpenter and over-provisioning placeholder pods.",
          "I also check that the instance warm-up setting is realistic so the ASG does not overshoot, and that the application itself is not the bottleneck: if every request hits one database, adding app instances just moves the queue."
        ],
        followups: [
          "How does predictive scaling decide capacity?",
          "What are placeholder pods and why do they help Kubernetes scale faster?"
        ]
      }
    ]
  },
  {
    id: "azure",
    title: "Azure",
    blurb: "Tenants and management groups, Entra ID and RBAC, managed identities and workload identity federation, VNets and private endpoints, AKS and ACR, Key Vault, Bicep vs Terraform, Azure Policy and cost, plus the pull and pipeline-auth failures you will be asked to debug.",
    items: [
      // ===================== Identity and governance =====================
      {
        id: "azure-hierarchy",
        cat: "Identity, security and governance",
        level: "E",
        q: "Explain tenants, management groups, subscriptions and resource groups, and how you would organise them.",
        a: [
          "The tenant is the Microsoft Entra ID directory: users, groups, app registrations and service principals. Every subscription trusts exactly one tenant. Below the tenant root there is a tree of management groups, then subscriptions, then resource groups, then resources. RBAC assignments and Azure Policy assigned at any level inherit downwards.",
          "Subscriptions are the main boundary for billing, quotas and blast radius, similar to AWS accounts. Resource groups are lifecycle containers: things that are deployed and deleted together, like one application's resources in one environment.",
          "I follow the Cloud Adoption Framework landing zone shape: management groups for Platform (identity, management, connectivity subscriptions) and Landing Zones split into Corp (connected to the hub network) and Online (internet-facing), plus Sandbox and Decommissioned. Policies like allowed regions and mandatory diagnostics are assigned at management group level so every new subscription gets them automatically."
        ],
        followups: [
          "Can a subscription move between tenants, and what breaks if it does?",
          "Why not one subscription with many resource groups?"
        ]
      },
      {
        id: "azure-rbac-vs-entra-roles",
        cat: "Identity, security and governance",
        level: "M",
        q: "What is the difference between Azure RBAC roles and Microsoft Entra roles?",
        a: [
          "They are two separate permission systems. Entra roles (Global Administrator, User Administrator, Application Administrator) control the directory itself: creating users, managing app registrations, resetting passwords, consenting to permissions. Azure RBAC roles (Owner, Contributor, Reader, and hundreds of service-specific roles like AcrPull or Key Vault Secrets User) control Azure resources and are assigned at a scope: management group, subscription, resource group or resource.",
          "A Global Administrator does not automatically have access to subscriptions; they can elevate themselves to User Access Administrator at the root scope, which is a deliberate, audited break-glass step. Conversely, a subscription Owner cannot create users in the directory.",
          "For least privilege I assign RBAC to groups, not individuals, at the narrowest scope that works, prefer data-plane roles (Storage Blob Data Reader) over broad control-plane ones, avoid Owner except for a few platform identities, and use Privileged Identity Management so privileged roles are activated just in time with approval and expiry."
        ],
        followups: [
          "Why can Contributor not assign roles?",
          "What is the difference between control plane and data plane roles on a storage account?"
        ]
      },
      {
        id: "azure-managed-identities",
        cat: "Identity, security and governance",
        level: "M",
        q: "What are managed identities, system-assigned versus user-assigned, and when do you use each?",
        a: [
          "A managed identity is a service principal whose credentials Azure manages and rotates; code gets tokens from the local identity endpoint, or through the Azure SDK's DefaultAzureCredential, without any secret in config. You grant it RBAC roles like any other principal.",
          "A system-assigned identity is tied to one resource: created with it, deleted with it. Good for a single VM or function app that needs its own access. A user-assigned identity is a standalone resource that can be attached to many resources and survives their deletion. I prefer user-assigned for most production work because I can create it and its role assignments first, in the same deployment, before the compute exists, avoiding a chicken-and-egg problem and role-assignment propagation delays, and because blue/green replacements keep the same identity.",
          "The rule for teams: no client secrets for anything that runs in Azure. Managed identity inside Azure, workload identity federation for things running outside, like GitHub Actions or Kubernetes pods."
        ],
        followups: [
          "How long can a new role assignment take to take effect?",
          "How does DefaultAzureCredential pick which credential to use?"
        ]
      },
      {
        id: "azure-workload-identity-federation",
        cat: "Identity, security and governance",
        level: "H",
        q: "How does workload identity federation work, for GitHub Actions and for AKS pods?",
        a: [
          "The idea is the same as OIDC federation on AWS. An Entra app registration or a user-assigned managed identity gets a federated identity credential that trusts tokens from an external issuer with a specific subject. The workload presents its OIDC token, Entra validates issuer, subject and audience (api://AzureADTokenExchange), and returns an Entra access token. No secret is stored anywhere.",
          "For GitHub Actions, the federated credential's issuer is token.actions.githubusercontent.com and the subject is something like repo:org/repo:environment:production or repo:org/repo:ref:refs/heads/main. The workflow needs id-token: write and uses azure/login with client-id, tenant-id and subscription-id but no secret. In Azure DevOps, service connections can use workload identity federation the same way, and that is now the recommended type over secret-based connections.",
          "For AKS, I enable the OIDC issuer and workload identity on the cluster, create a user-assigned identity with a federated credential whose subject is system:serviceaccount:namespace:name, annotate the Kubernetes service account with the identity's client ID, and label the pod azure.workload.identity/use: 'true'. A mutating webhook projects the token and env vars and the SDK does the exchange. This replaced the deprecated AAD pod-managed identity."
        ],
        code: {
          lang: "bash",
          src: [
            "az identity federated-credential create --name gha-prod \\",
            "  --identity-name id-deployer --resource-group rg-identity \\",
            "  --issuer https://token.actions.githubusercontent.com \\",
            "  --subject repo:acme/infra:environment:production \\",
            "  --audiences api://AzureADTokenExchange"
          ]
        },
        followups: [
          "Why do subjects not support wildcards, and how do you handle many branches?",
          "What happens if the service account name in the subject has a typo?"
        ]
      },
      {
        id: "azure-policy",
        cat: "Identity, security and governance",
        level: "M",
        q: "How do you use Azure Policy for governance, and how does it differ from RBAC?",
        a: [
          "RBAC controls who can do something; Policy controls what the resulting resources may look like, regardless of who does it. Even an Owner cannot create a public storage account if a policy denies it.",
          "Policies have effects: Audit and AuditIfNotExists report non-compliance; Deny blocks the request; Modify adds or changes properties such as tags; DeployIfNotExists deploys a companion resource like diagnostic settings or a private DNS zone record, using a managed identity, and existing resources can be fixed with remediation tasks. Policies are grouped into initiatives such as the Microsoft cloud security benchmark, assigned at management group scope, with exemptions for documented exceptions.",
          "I roll out new policies in Audit first, check the compliance report, fix or exempt, then switch to Deny. On AKS, Azure Policy uses Gatekeeper under the hood to enforce rules inside the cluster, like no privileged containers or images only from our ACR."
        ],
        followups: [
          "Why can a DeployIfNotExists policy not fix existing resources on its own?",
          "How do you test a Deny policy without breaking pipelines?"
        ]
      },
      // ===================== Networking =====================
      {
        id: "azure-vnet-nsg",
        cat: "Networking",
        level: "E",
        q: "Explain VNets, subnets and NSGs, and how they compare to AWS.",
        a: [
          "A VNet is regional and spans all availability zones in the region, unlike an AWS VPC subnet which is per AZ; Azure subnets are also regional. Azure reserves five IPs per subnet. Some services need a dedicated or delegated subnet (App Service VNet integration, Container Apps environments, Azure Firewall, Bastion, Application Gateway).",
          "NSGs are stateful allow and deny rules with priorities, attachable to a subnet, a NIC, or both, in which case traffic must pass both. They have default rules allowing VNet-to-VNet and load balancer traffic and denying the internet inbound. Service tags (Storage, AzureCloud, AzureContainerRegistry) and application security groups let me write rules without hard-coded IPs. So an NSG is somewhere between an AWS security group and a NACL.",
          "Routing uses system routes by default, with user-defined route tables to send 0.0.0.0/0 through Azure Firewall or an NVA in a hub. For outbound internet, I use NAT Gateway on subnets explicitly, because default outbound access for new VNets is being retired and implicit SNAT is unpredictable."
        ],
        followups: [
          "What happens when an NSG on the subnet allows traffic but the NIC NSG does not?",
          "What is an application security group?"
        ]
      },
      {
        id: "azure-private-endpoints",
        cat: "Networking",
        level: "M",
        q: "Private endpoints versus service endpoints, and how does DNS make private endpoints work?",
        a: [
          "Service endpoints extend the subnet's identity to a PaaS service over the Azure backbone; the service still has a public IP, but its firewall can allow only that subnet. They are free and simple but do not work from on-prem or peered VNets in other regions in the same way, and the endpoint is still public. Private endpoints put a NIC with a private IP from my subnet in front of a specific resource instance, such as one storage account or one Key Vault, and I can then disable public network access entirely.",
          "DNS is the part people get wrong. The service name, for example mystore.blob.core.windows.net, has a CNAME to mystore.privatelink.blob.core.windows.net. I create a private DNS zone privatelink.blob.core.windows.net, link it to the VNets, and add an A record for the endpoint's IP (a private DNS zone group on the endpoint does this automatically). Clients then resolve the same hostname to the private IP. In hub-and-spoke, zones are centralised in the connectivity subscription and linked to the hub, and on-prem uses Azure DNS Private Resolver to forward those zones.",
          "If DNS is wrong the symptom is clients resolving the public IP and getting 403s because public access is disabled. nslookup from the client is always my first check."
        ],
        code: {
          lang: "bash",
          src: [
            "nslookup mystore.blob.core.windows.net",
            "# expect: mystore.privatelink.blob.core.windows.net -> 10.x.x.x, not a public IP"
          ]
        },
        followups: [
          "How do you automate DNS records for private endpoints across 100 subscriptions?",
          "Why might a private endpoint work from one VNet but not from a peered one?"
        ]
      },
      {
        id: "azure-hub-spoke",
        cat: "Networking",
        level: "H",
        q: "Design hub-and-spoke networking in Azure. When would you use Virtual WAN instead?",
        a: [
          "The hub VNet in a connectivity subscription holds shared services: Azure Firewall, VPN or ExpressRoute gateway, Bastion, DNS Private Resolver. Each workload spoke peers with the hub. Peering is not transitive, so spoke-to-spoke traffic goes through the firewall via user-defined routes (0.0.0.0/0 and the other spokes' ranges to the firewall's private IP), which also gives central inspection and egress control. Spokes use the hub gateway via 'use remote gateways' on the peering.",
          "Virtual WAN is a Microsoft-managed hub: routing between connected VNets, branches and VPNs is automatic, and secured hubs include Azure Firewall with routing intent. It suits many regions, many branches and SD-WAN integration, and reduces route table maintenance. The trade-off is less control and some features arriving later than in self-managed hubs.",
          "Either way, plan address space across the organization from the start, centralise private DNS zones, and use Azure Policy to stop teams from creating their own public IPs or peering spokes directly to each other."
        ],
        followups: [
          "Why is VNet peering not transitive, and how do you get around it?",
          "How do you route AKS egress through Azure Firewall?"
        ]
      },
      // ===================== Containers and compute =====================
      {
        id: "azure-aks-networking",
        cat: "Containers and compute",
        level: "H",
        q: "Explain the AKS networking options and which you would choose today.",
        a: [
          "kubenet gives nodes VNet IPs and pods IPs from a separate range with route tables; it is legacy and being retired, so I would not choose it for anything new. Azure CNI (flat, node subnet) gives every pod a real VNet IP, which makes pods directly routable but burns IP space fast. Azure CNI with dynamic pod IP allocation uses a separate pod subnet, which improves utilisation and lets you scope NSGs per pod subnet.",
          "Azure CNI Overlay is my default today: nodes get VNet IPs, pods get IPs from a private overlay CIDR that does not consume VNet space, and traffic leaving the cluster is SNATed to the node IP. It scales to large clusters without big subnets. The trade-off is that pods are not directly addressable from outside the cluster, which rarely matters when ingress goes through a load balancer or gateway.",
          "On top of that, Azure CNI powered by Cilium replaces kube-proxy and the network policy engine with eBPF, giving better performance and network policy enforcement; I usually pair it with Overlay. For egress I set outboundType to NAT gateway or userDefinedRouting through Azure Firewall, and use a private cluster or authorised IP ranges for the API server."
        ],
        followups: [
          "How many IPs does a flat Azure CNI cluster with 50 nodes and max pods 30 need?",
          "What changes when you set outboundType to userDefinedRouting?"
        ]
      },
      {
        id: "azure-aks-identity",
        cat: "Containers and compute",
        level: "M",
        q: "What identities does an AKS cluster use, and how do humans authenticate to it?",
        a: [
          "There are several. The cluster (control plane) identity, a managed identity used by AKS to manage Azure resources like load balancers and public IPs in the node resource group and, if needed, to join subnets in my VNet. The kubelet identity, a managed identity on the nodes used to pull images from ACR. And workload identities, per application, through workload identity federation. Mixing these up is behind most permission errors.",
          "For humans I use Entra ID integration with Azure RBAC for Kubernetes authorization, so access is granted with roles like Azure Kubernetes Service RBAC Reader scoped to the cluster or a namespace, managed alongside other Azure permissions, and I disable local accounts so there is no static admin kubeconfig. kubelogin handles the token flow for kubectl, including non-interactive modes for pipelines.",
          "Alternatively Entra integration with Kubernetes RBAC binds Entra groups to Roles and RoleBindings inside the cluster; that is more Kubernetes-native but scattered across clusters."
        ],
        code: {
          lang: "bash",
          src: [
            "az aks get-credentials -g rg-aks -n aks-prod",
            "kubelogin convert-kubeconfig -l azurecli",
            "kubectl get nodes"
          ]
        },
        followups: [
          "Why disable local accounts?",
          "Which identity needs Network Contributor on a custom VNet subnet?"
        ]
      },
      {
        id: "azure-compute-choice",
        cat: "Containers and compute",
        level: "M",
        q: "App Service, Container Apps or AKS: how do you choose?",
        a: [
          "App Service is the most managed: deploy code or a container to a plan, get deployment slots, autoscale, auth, custom domains and certificates. It suits classic web apps and APIs, and teams who want no infrastructure at all. The plan is the unit of cost, so many small apps can share one.",
          "Container Apps runs containers on a managed Kubernetes-based platform without exposing Kubernetes: revisions with traffic splitting, KEDA-based scale rules including scale to zero, Dapr integration, jobs, and consumption or dedicated workload profiles. It is my default for microservices and event-driven workers when the team does not need the Kubernetes API.",
          "AKS gives the full Kubernetes API and ecosystem: operators, service mesh, GitOps with Flux or Argo CD, custom networking, GPU pools, and a platform for many teams. It costs more in people time: upgrades, node pools, add-ons. AKS Automatic narrows that gap by preconfiguring production defaults. My rule: start with the most managed option that meets requirements, and move down the stack only for a concrete reason."
        ],
        followups: [
          "What does Container Apps not let you do that AKS does?",
          "How do deployment slots enable zero-downtime releases on App Service?"
        ]
      },
      {
        id: "azure-acr",
        cat: "Containers and compute",
        level: "E",
        q: "How do you set up Azure Container Registry securely for multiple clusters and pipelines?",
        a: [
          "Disable the admin user, which is a shared username and password. Pipelines push using a workload-identity-federated service principal or managed identity with AcrPush, clusters pull with the kubelet identity holding AcrPull, scoped to the registry. az aks update --attach-acr does that role assignment for you.",
          "Premium SKU when I need private endpoints, geo-replication to the regions where clusters run, content trust, or customer-managed keys. With a private endpoint I disable public network access and make sure both the registry and its data endpoint resolve privately.",
          "Then hygiene: Defender for Containers or another scanner for vulnerabilities, retention and purge tasks for untagged manifests, repository-scoped tokens for external consumers, and Azure Policy so clusters can only run images from our registry. ACR Tasks can build images in Azure and cache public base images via artifact cache to avoid Docker Hub rate limits."
        ],
        followups: [
          "What is the ACR data endpoint and why does it matter for firewalls?",
          "How would you share one registry across subscriptions?"
        ]
      },
      // ===================== Secrets and security =====================
      {
        id: "azure-key-vault",
        cat: "Identity, security and governance",
        level: "M",
        q: "How do you use Key Vault, and what changed with the RBAC permission model?",
        a: [
          "Key Vault stores secrets, keys and certificates; Managed HSM is the single-tenant option for stricter key requirements. Apps get secrets at runtime via managed identity, either from the SDK, App Service and Container Apps Key Vault references, or on AKS the Secrets Store CSI driver (Key Vault provider) or External Secrets Operator.",
          "The older model was vault access policies: a list per vault of who can get or list secrets, keys and certificates. The recommended model now is Azure RBAC, with data-plane roles like Key Vault Secrets User, Key Vault Secrets Officer and Key Vault Crypto User, which can be scoped to the vault or a single secret, managed with the same tooling and PIM as other roles. A gotcha when switching: the person who created the vault does not automatically get data access under RBAC, even as Owner, so pipelines suddenly fail to write secrets.",
          "Protection settings: soft delete is always on, and I enable purge protection on production vaults so a deleted secret or key cannot be destroyed before the retention period ends. Private endpoint with public access disabled, diagnostic logs to Log Analytics, and one vault per app per environment to keep blast radius and permissions small."
        ],
        followups: [
          "Why does an Owner get 403 reading a secret?",
          "What is the downside of purge protection when you try to recreate a vault with the same name?"
        ]
      },
      {
        id: "azure-defender-security",
        cat: "Identity, security and governance",
        level: "E",
        q: "What are Microsoft Defender for Cloud and Sentinel, and where do they fit in a DevOps setup?",
        a: [
          "Defender for Cloud does posture management and workload protection. The free tier gives a secure score and recommendations against benchmarks; paid plans add threat detection for servers, containers, storage, databases and Key Vault, vulnerability scanning for images in ACR and running containers, and DevOps security that connects GitHub and Azure DevOps repos to surface IaC and secret findings.",
          "Microsoft Sentinel is the SIEM and SOAR built on Log Analytics: it ingests Entra sign-in logs, activity logs, Defender alerts and third-party data, correlates them into incidents, and runs playbooks.",
          "In practice the DevOps team makes sure every subscription is onboarded by policy, diagnostic settings flow into the central workspace, and recommendations feed back into IaC modules so fixes land in code rather than in the portal."
        ],
        followups: [
          "How do you prioritise hundreds of Defender recommendations?",
          "Which logs would you send to Sentinel first?"
        ]
      },
      // ===================== DevOps and IaC =====================
      {
        id: "azure-bicep-vs-terraform",
        cat: "DevOps and IaC",
        level: "M",
        q: "Bicep or Terraform for Azure?",
        a: [
          "Bicep is Microsoft's DSL that compiles to ARM templates. There is no state file: Azure Resource Manager is the state, and deployments are incremental by default. New resource types and API versions are available on day one because Bicep talks to ARM directly. what-if shows a preview, and deployment stacks add managed lifecycle with deny settings and cleanup of resources removed from the template. It is Azure only.",
          "Terraform (or OpenTofu) with the azurerm and azapi providers works across clouds and SaaS (Entra ID through azuread, GitHub, Datadog, Cloudflare), has a richer plan, a big module ecosystem and testing tools, but brings state to manage and occasionally lags new Azure features, which azapi fills.",
          "My choice: an Azure-only shop with Microsoft-centric skills and Azure DevOps often does well with Bicep and Azure Verified Modules. A multi-cloud organization, or one already standardised on Terraform pipelines and policy tooling, should stay on Terraform. Mixing is fine at a boundary, for example Terraform for the platform and Bicep for app teams, but not for the same resources."
        ],
        code: {
          lang: "bash",
          src: [
            "az deployment group what-if -g rg-app-prod -f main.bicep -p env=prod",
            "az deployment group create -g rg-app-prod -f main.bicep -p env=prod"
          ]
        },
        followups: [
          "What does complete deployment mode do and why is it dangerous?",
          "How does azapi help Terraform keep up with Azure?"
        ]
      },
      {
        id: "azure-devops-vs-github-actions",
        cat: "DevOps and IaC",
        level: "M",
        q: "Azure DevOps or GitHub Actions? How do they compare for deploying to Azure?",
        a: [
          "Azure DevOps is a suite: Boards, Repos, Pipelines (YAML multi-stage), Artifacts and Test Plans. Pipelines have service connections, environments with approvals and checks, variable groups linked to Key Vault, and mature self-hosted agent pools including VM scale set agents and Managed DevOps Pools. It is strong in enterprises with heavy compliance and boards-driven workflows.",
          "GitHub Actions lives with the code, has a huge marketplace, OIDC federation built in, environments with required reviewers, reusable workflows, and GitHub Advanced Security. Microsoft's own investment has been weighted toward GitHub, and many organizations are migrating, but Azure DevOps remains supported and widely used.",
          "For Azure deployments both are equally capable. I choose based on where the code and the people already are. Whatever the tool, the patterns are the same: workload identity federation rather than secrets, environment approvals for prod, templates or reusable workflows for consistency, and pinned versions of tasks or actions."
        ],
        followups: [
          "How would you migrate pipelines from Azure DevOps to GitHub Actions?",
          "What is the equivalent of a variable group in GitHub?"
        ]
      },
      // ===================== Operations and cost =====================
      {
        id: "azure-monitor-log-analytics",
        cat: "Operations and cost",
        level: "E",
        q: "How is monitoring structured in Azure: Azure Monitor, Log Analytics and Application Insights?",
        a: [
          "Azure Monitor is the umbrella. Platform metrics come for free from every resource. Logs go to Log Analytics workspaces only if you configure diagnostic settings per resource, or use Azure Policy to enforce them, which is a common gap. Activity logs record control-plane operations per subscription. Application Insights, now workspace-based, collects application telemetry: requests, dependencies, exceptions and traces, increasingly via the OpenTelemetry distro.",
          "I query everything with KQL, build alerts on metrics or log queries with action groups for routing, and use workbooks or Azure Managed Grafana for dashboards. For AKS, Container insights plus the managed Prometheus service feeds Grafana.",
          "Workspace design: usually one central workspace per region or per environment, with resource-context RBAC so teams see only their own logs. Cost control matters: Basic and Auxiliary log tiers for high-volume, rarely queried logs, data collection rules to filter at ingestion, retention set deliberately, and a daily cap on non-prod workspaces."
        ],
        code: {
          lang: "kql",
          src: [
            "AppRequests",
            "| where TimeGenerated > ago(1h)",
            "| summarize total = count(), failed = countif(Success == false) by bin(TimeGenerated, 5m)",
            "| extend error_rate = todouble(failed) / total"
          ]
        },
        followups: [
          "Why are some resource logs missing from the workspace?",
          "How do you keep Log Analytics costs under control?"
        ]
      },
      {
        id: "azure-cost-management",
        cat: "Operations and cost",
        level: "M",
        q: "How do you manage and reduce Azure costs?",
        a: [
          "Visibility first: Cost Management with views by subscription, resource group and tag, budgets with alerts per subscription, anomaly alerts, and exports to storage for FinOps reporting. Mandatory tags (owner, cost centre, environment) enforced by Azure Policy so costs can be attributed.",
          "Then levers. Azure Advisor rightsizing and idle resource findings. Reservations and savings plans for steady compute. Azure Hybrid Benefit if the company has Windows Server or SQL Server licences. Spot VMs and spot node pools in AKS for interruptible workloads, cluster autoscaler or node autoprovisioning, and stopping dev AKS clusters and VMs out of hours. Storage tiers and lifecycle management for blobs. Log Analytics ingestion, which often surprises people, reduced with data collection rules and cheaper log tiers.",
          "Also watch the hidden ones: orphaned managed disks and public IPs after VM or cluster deletions, premium SKUs chosen for one feature, and cross-region egress."
        ],
        followups: [
          "Reservation or savings plan for a workload that may change VM size?",
          "How do you find orphaned resources at scale?"
        ]
      },
      // ===================== Scenarios =====================
      {
        id: "azure-scenario-aks-acr-pull",
        cat: "Scenarios",
        level: "M",
        q: "Pods on AKS fail with ImagePullBackOff from your ACR: '401 Unauthorized' or 'failed to resolve reference'. How do you fix it?",
        a: [
          "First I read the exact error in kubectl describe pod. Unauthorized or 403 means identity; a DNS or i/o timeout means network. The image name and tag also deserve a check, because a typo looks like 'not found'.",
          "For identity: the kubelet identity, not the cluster identity and not my own user, needs AcrPull on the registry. az aks check-acr validates that from inside the cluster, and az aks update --attach-acr fixes it. If the registry is in another subscription or tenant, the role assignment must be made there; cross-tenant needs an image pull secret or a different approach. New role assignments can take a few minutes to propagate.",
          "For network: if the ACR has public access disabled, nodes must reach it through a private endpoint, and both the registry hostname and the regional data endpoint must resolve to private IPs through privatelink.azurecr.io linked to the cluster's VNet. If egress goes through Azure Firewall, the firewall must allow the ACR login server and data endpoint. A pod with nslookup from a node tells me which IP it is resolving."
        ],
        code: {
          lang: "bash",
          src: [
            "kubectl describe pod api-7d9f -n web | sed -n '/Events/,$p'",
            "az aks check-acr -g rg-aks -n aks-prod --acr acmeprod.azurecr.io",
            "az aks update -g rg-aks -n aks-prod --attach-acr acmeprod"
          ]
        },
        followups: [
          "Why does attach-acr fail for some engineers but not others?",
          "How would you pull from an ACR in a different tenant?"
        ]
      },
      {
        id: "azure-scenario-pipeline-auth",
        cat: "Scenarios",
        level: "M",
        q: "A pipeline that deploys to Azure suddenly fails to authenticate. How do you troubleshoot?",
        a: [
          "Read the AADSTS error code, because it usually says exactly what is wrong. AADSTS7000215 or 7000222 means an invalid or expired client secret, which is the most common cause of 'suddenly': secrets expire, often after a year. The fix is moving the service connection or workflow to workload identity federation so there is nothing to expire.",
          "With federation, AADSTS700213 or 70021 means no matching federated identity credential: the token's subject does not match. Typical reasons are the workflow now runs in a GitHub environment, which changes the subject from ref:refs/heads/main to environment:production, the repo or org was renamed, or the job is triggered by pull_request. I compare the subject in the error with the configured credential exactly, case included. Missing id-token: write permission produces an error before Azure is even contacted.",
          "If login succeeds but deployment fails with AuthorizationFailed, it is RBAC: the principal lacks a role at that scope, the subscription ID is wrong, or the role was just assigned and has not propagated. Also check conditional access policies on workload identities and whether someone deleted and recreated the app registration, which changes its object ID."
        ],
        followups: [
          "How would you prevent secret-expiry outages organisation-wide?",
          "What subject does a pull_request-triggered workflow present?"
        ]
      },
      {
        id: "azure-scenario-private-endpoint-dns",
        cat: "Scenarios",
        level: "H",
        q: "After disabling public access on a storage account, an app in a peered spoke VNet gets 403 errors, while an app in the hub works. Why?",
        a: [
          "The 403 with 'This request is not authorized' after public access is disabled almost always means the client is still reaching the public endpoint, which means DNS. The hub app works because the privatelink.blob.core.windows.net private DNS zone is linked to the hub VNet. The spoke VNet either has no link to the zone or uses custom DNS servers that do not forward to Azure DNS (168.63.129.16) or to the DNS Private Resolver.",
          "I confirm with nslookup from the spoke workload: a public IP in the answer proves it. Fix by linking the zone to the spoke or, better in hub-and-spoke, pointing spoke DNS at the central resolver that has the zones linked, so every spoke resolves consistently. Then check the NSG and any UDR on the path allow traffic to the endpoint IP, and that network policies for private endpoints are not blocking on the subnet.",
          "To stop this recurring, I use Azure Policy with DeployIfNotExists to create DNS zone group records centrally and to enforce the standard DNS settings on new VNets."
        ],
        followups: [
          "What is 168.63.129.16 and why does it matter?",
          "How does on-prem resolve private endpoint names?"
        ]
      },
      {
        id: "azure-scenario-aks-upgrade-stuck",
        cat: "Scenarios",
        level: "H",
        q: "An AKS node pool upgrade has been running for two hours and seems stuck. What do you check?",
        a: [
          "Usually it is a drain that cannot finish. AKS upgrades by surging new nodes, cordoning and draining old ones, and drain respects PodDisruptionBudgets. A PDB with zero allowed disruptions, for example minAvailable equal to replicas or a single-replica deployment with minAvailable 1, blocks eviction. kubectl get pdb -A shows ALLOWED DISRUPTIONS at 0, and events show eviction failures.",
          "Other causes: not enough quota or subnet IPs to create surge nodes (with flat Azure CNI each surge node needs a block of pod IPs), pods with long termination grace periods, or a failed operation leaving the cluster in a Failed provisioning state. az aks show reports provisioningState and the activity log shows the error.",
          "Fixes: temporarily relax the offending PDB or scale the deployment up, increase subnet capacity or reduce max surge, and set the node pool's drain timeout and undrainable-node behaviour deliberately. For the future: PDBs reviewed in CI, planned maintenance windows, and upgrading a non-prod cluster on the same version path first."
        ],
        code: {
          lang: "bash",
          src: [
            "az aks show -g rg-aks -n aks-prod --query '{state:provisioningState, power:powerState.code}'",
            "kubectl get pdb -A",
            "kubectl get events -A --field-selector reason=FailedEviction"
          ]
        },
        followups: [
          "How do max surge settings trade speed against capacity?",
          "How do you upgrade the control plane without upgrading node pools?"
        ]
      }
    ]
  }
]);
