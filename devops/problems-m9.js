window.DEVOPS_PROBLEMS = (window.DEVOPS_PROBLEMS || []).concat([
  {
    id: "pb-m9-jenkins-400-freestyle-migration",
    type: "design",
    diff: "H",
    title: "Plan a migration from 400 Jenkins freestyle jobs to GitLab CI",
    tags: ["jenkins", "gitlab-ci", "migration", "ci-cd", "oidc"],
    prompt: "A bank runs one Jenkins controller on a VM with 12 static agents, about 180 plugins and 400 freestyle jobs built up over eight years by 60 teams. Around 900 credentials are stored in Jenkins, including long-lived AWS keys used by 70 jobs that deploy to production. The company has bought GitLab Premium (self-managed) and wants Jenkins switched off within 9 months. Build logs for production deploys must be kept for one year for audit, releases cannot stop during the migration, and most teams have no time to rewrite pipelines themselves. Design the migration.",
    hints: [
      "Before designing anything, find out what the 400 jobs actually are. How many have run in the last 90 days?",
      "Design the target once (runners, reusable components, credentials model) and make each migration mostly filling in a template.",
      "How will you prove a migrated pipeline is equivalent before turning off the old job, and what happens to audit logs?"
    ],
    solution: [
      {
        h: "Clarify and scope",
        p: [
          "Ask: which jobs deploy to production and to which targets (VMs, Kubernetes, AWS accounts)? Which jobs need on-premises network access? Are there jobs triggered by other systems (cron, upstream jobs, remote API calls)? Who owns each job, and is there an existing CMDB of services? What compliance rules apply to approvals and separation of duties? What does GitLab Premium give us: protected environments, deployment approvals, merge trains and CI/CD components, but not Ultimate security dashboards.",
          "Success criteria: every active pipeline runs on GitLab with equal or better speed, no long-lived cloud keys remain, production deploys have recorded approvals, Jenkins is read-only by month 8 and off by month 9, and archived logs are searchable for a year."
        ]
      },
      {
        h: "Inventory and triage the 400 jobs",
        p: [
          "Export every job's type, label, last build date and build steps from the Script Console or the API into a spreadsheet. In practice a large share of jobs in old controllers have not run for months, and many are copies of each other with a different branch or parameter. Delete or archive jobs with no successful run in 90 days after a notice period to owners; that alone often removes a third of the work.",
          "Classify the rest into buckets. Simple: freestyle jobs that run a shell script or a build tool. Pattern: groups of near-identical jobs (build a Java service, deploy to environment X) that become one component. Complex: jobs relying on unusual plugins, upstream and downstream chains, or agents with special hardware or network access. Each bucket gets an effort estimate and an owner."
        ],
        code: {
          lang: "groovy",
          src: [
            "// Manage Jenkins > Script Console: CSV of jobs for triage (read-only)",
            "import hudson.model.*",
            "import jenkins.model.Jenkins",
            "def rows = ['name,type,label,lastBuild,lastSuccess,builders']",
            "Jenkins.get().getAllItems(Job.class).each { job ->",
            "  def label = (job instanceof AbstractProject) ? (job.getAssignedLabelString() ?: '') : ''",
            "  def steps = (job instanceof Project) ?",
            "      job.getBuilders().collect { it.getClass().getSimpleName() }.join('|') : ''",
            "  def last = job.getLastBuild()",
            "  def ok = job.getLastSuccessfulBuild()",
            "  rows << [job.getFullName(), job.getClass().getSimpleName(), label,",
            "           last ? last.getTime().format('yyyy-MM-dd') : 'never',",
            "           ok ? ok.getTime().format('yyyy-MM-dd') : 'never', steps].join(',')",
            "}",
            "println rows.join('\\n')"
          ]
        }
      },
      {
        h: "Design the target platform first",
        p: [
          "Runners: Kubernetes executor runners for general builds, with autoscaling through the cluster; a small pool of docker-autoscaler or shell runners inside the on-premises network for jobs that need internal access; and separate protected runners for production deploys, tagged prod-deploy and usable only from protected branches. Pre-pull common images and use an internal registry mirror and package proxy so build speed does not drop.",
          "Reuse: a ci-components project published in the CI/CD Catalog with versioned components for the common patterns found in triage (maven-build, node-build, docker-build, deploy-k8s, deploy-vm via Ansible). Most migrated projects become a short .gitlab-ci.yml that includes three or four components with inputs. A platform team owns the components and their tests.",
          "Credentials: replace AWS keys with OIDC id_tokens and one IAM role per project and environment, with the sub claim restricted to the project and the main branch. Remaining secrets (database passwords, API keys) move to Vault or a cloud secret manager, not to plain CI variables. Production environments are protected with required approvals from a group that is not the author, which gives separation of duties and an audit record in GitLab."
        ],
        code: {
          lang: "yaml",
          src: [
            "# Typical migrated project: the old 120-line freestyle job becomes this",
            "include:",
            "  - component: $CI_SERVER_FQDN/platform/ci-components/maven-build@3",
            "    inputs: { java_version: '21' }",
            "  - component: $CI_SERVER_FQDN/platform/ci-components/docker-build@3",
            "  - component: $CI_SERVER_FQDN/platform/ci-components/deploy-k8s@3",
            "    inputs:",
            "      environment: staging",
            "      aws_role_arn: arn:aws:iam::111111111111:role/orders-deploy-staging",
            "  - component: $CI_SERVER_FQDN/platform/ci-components/deploy-k8s@3",
            "    inputs:",
            "      environment: production",
            "      aws_role_arn: arn:aws:iam::222222222222:role/orders-deploy-prod",
            "      when: manual          # protected environment adds required approvals"
          ]
        }
      },
      {
        h: "Migration mechanics: waves, parallel runs and cutover",
        p: [
          "Month 1 to 2: build the runners, components and OIDC roles, then migrate two pilot teams with different stacks. Fix the components based on what they hit. Month 3 to 7: migrate in waves of 8 to 12 teams, simple bucket first. A small migration squad does the conversion with each team, because teams without time will otherwise never start. GitLab's Jenkins migration guidance and tooling help with the first draft; a human still reviews each pipeline.",
          "For each job, run old and new pipelines in parallel for one or two weeks on the same commits and compare: artifacts (checksums or image digests where builds are reproducible), test counts, durations and deploy results. Then cut over: disable the Jenkins job (do not delete it), remove its credentials, and point webhooks and any external triggers at GitLab. Upstream and downstream chains become needs, parent-child or multi-project triggers.",
          "Month 8: Jenkins goes read-only (no new jobs, no config changes), and any remaining stragglers get escalated. Month 9: export and archive logs, then shut down the controller and agents and revoke all remaining Jenkins credentials at the source."
        ]
      },
      {
        h: "Failure modes, audit and risk",
        p: [
          "Releases must not stop. Keep the Jenkins job enabled but unused for one release cycle after cutover so teams can fall back. Freeze production deploy pipelines during peak business periods. Watch runner capacity closely as waves land; queue time on GitLab is the metric most likely to cause a revolt.",
          "Audit: export the build logs and metadata of production deploy jobs from JENKINS_HOME before shutdown into object storage with a one-year retention lock, indexed by job name and date. GitLab deployment records, approvals and job logs cover the new period; set artifact and log retention to match the policy.",
          "Security: the migration is a chance to delete hundreds of credentials. Track a burn-down of Jenkins credentials and AWS access keys; the goal is zero long-lived cloud keys at the end. Rotate any secret that was ever visible in a Jenkins job config or log."
        ],
        list: [
          "Metrics to report weekly: jobs migrated, jobs deleted, credentials removed, median pipeline duration old vs new, runner queue time, failed deploys.",
          "Common traps: hidden cron-triggered jobs, jobs called by other systems through the Jenkins API, agents with hand-installed tools, and secrets embedded in shell steps.",
          "Follow-ups an interviewer may ask: how to handle Windows or macOS builds (dedicated runners), how to enforce scans across all projects (pipeline execution policies are an Ultimate feature, so on Premium use mandatory components plus protected branches and review)."
        ]
      }
    ]
  },
  {
    id: "pb-m9-jenkins-agents-offline",
    type: "troubleshoot",
    diff: "M",
    title: "Jenkins agents offline and builds queued forever after an upgrade",
    tags: ["jenkins", "kubernetes", "ci-cd", "java"],
    prompt: "Over the weekend the platform team upgraded the Jenkins controller to the latest LTS baseline and updated all plugins. On Monday morning 140 builds sit in the queue. Hovering over them shows 'Waiting for next available executor on linux' and, for some, 'There are no nodes with the label docker-build'. The six static SSH agents all show a red cross. The Kubernetes cloud keeps creating agent pods that disappear within about 30 seconds, and the cloud's container cap of 50 is always full. Nothing was changed in the Jenkinsfiles. Find out why and get builds flowing.",
    hints: [
      "There are probably several independent causes. Look at each class of agent separately: static SSH agents, Kubernetes pods, and the missing label.",
      "What does a new LTS baseline sometimes change about the runtime that agents need?",
      "Pod agents that vanish quickly leave clues in the jnlp container logs and in the pod events, if you catch them before deletion."
    ],
    solution: [
      {
        h: "Get the facts from the queue and the nodes",
        p: [
          "Start in the Script Console so you see every node and every queued item with its reason, instead of clicking through pages. Then open the log of one static agent (Manage Jenkins, Nodes, the agent, Log) and the controller log. Note the exact errors; they decide the fix."
        ],
        code: {
          lang: "groovy",
          src: [
            "// Manage Jenkins > Script Console",
            "Jenkins.get().computers.each { c ->",
            "  println \"${c.name}\\tonline=${c.online}\\tbusy=${c.countBusy()}/${c.countExecutors()}\\tcause=${c.offlineCause}\"",
            "}",
            "Jenkins.get().queue.items.each { println \"${it.task.fullDisplayName}: ${it.why}\" }",
            "// Which labels exist at all?",
            "println Jenkins.get().labels.collect { it.name }.sort()"
          ]
        }
      },
      {
        h: "Static SSH agents: the Java version",
        p: [
          "The agent logs show the launcher failing right after the agent.jar transfer with java.lang.UnsupportedClassVersionError, or a message that the agent requires a newer Java. Current Jenkins LTS baselines require Java 21 or newer on the controller and on agents. The controller image was upgraded with its own JDK, but the static agents still run Java 17, so remoting cannot start.",
          "Fix: install a Java 21 (or 25) runtime on the agents with your config management and set the JavaPath in each node's SSH launcher if it is not the default java on the PATH. Relaunch the agents. Check with java -version over SSH as the agent user."
        ],
        code: {
          lang: "bash",
          src: [
            "# On one agent, as the user Jenkins connects with",
            "ssh jenkins@agent-03 'java -version 2>&1; df -h /home/jenkins'",
            "",
            "# Install Java 21 with your config management, e.g. an Ansible ad hoc run",
            "ansible linux_agents -b -m ansible.builtin.package -a 'name=openjdk-21-jre-headless state=present'",
            "",
            "# Then in the node config: Launch method SSH > Advanced > JavaPath",
            "#   /usr/lib/jvm/java-21-openjdk-amd64/bin/java   (path differs by distro)"
          ]
        }
      },
      {
        h: "Kubernetes pods that die in 30 seconds",
        p: [
          "Watch the agent namespace and catch a pod before it is deleted. The pod events and the jnlp container log tell you whether the problem is scheduling, image pulling or connecting. In this scenario the pod template in JCasC pins the jnlp container to an old inbound-agent image tag built on Java 17, so the container exits immediately with the same class version error. Jenkins sees the agent never connected, deletes the pod and creates another, which fills the container cap with dead pods and blocks everything else.",
          "Other causes with the same symptom: the agent cannot reach the controller URL configured for the cloud (wrong jenkinsUrl or a WebSocket upgrade blocked by a proxy), a NetworkPolicy blocks egress to the controller, the image cannot be pulled, or a ResourceQuota rejects the pod. The commands below separate them quickly."
        ],
        code: {
          lang: "bash",
          src: [
            "kubectl -n jenkins-agents get pods -w                      # watch pods appear and vanish",
            "kubectl -n jenkins-agents get events --sort-by=.lastTimestamp | tail -20",
            "kubectl -n jenkins-agents logs POD -c jnlp                 # connect errors, Java errors",
            "kubectl -n jenkins-agents describe pod POD | sed -n '/Containers:/,/Events:/p'",
            "kubectl -n jenkins-agents describe resourcequota          # rejected for quota?",
            "",
            "# Keep failed pods around while debugging: in the pod template set",
            "#   podRetention: onFailure    (set it back to never afterwards)",
            "",
            "# Fix in jenkins.yaml (JCasC): use the jnlp image matching the new Java baseline",
            "#   containers:",
            "#     - name: jnlp",
            "#       image: jenkins/inbound-agent:latest-jdk21   # or a pinned jdk21 tag you mirror",
            "# Reload: Manage Jenkins > Configuration as Code > Reload existing configuration"
          ]
        }
      },
      {
        h: "The missing docker-build label, and disk space",
        p: [
          "The Script Console shows no label named docker-build. The JCasC file updated during the upgrade renamed the pod template label to docker, so jobs asking for docker-build wait forever: Jenkins never provisions a node for a label no cloud or agent offers. Restore the old label on the template (labels can be a space-separated list, so offer both) and plan the rename properly with the teams later.",
          "While checking nodes, one static agent showed an offline cause from the disk space monitor. Jenkins marks agents offline when free space in the workspace or temp folder falls below a threshold. Old workspaces from deleted branches piled up. Clean them, add cleanWs() in post blocks or a periodic cleanup, and keep the threshold rather than disabling it."
        ]
      },
      {
        h: "Prevention",
        p: [
          "This was an upgrade without a rehearsal. Next time restore last night's backup into a staging controller, apply the upgrade there, and run a smoke pipeline on every agent type and label before touching production. Read the LTS upgrade guide for each baseline; Java requirement changes are announced well in advance.",
          "Monitor the build system like production: export metrics (the Prometheus metrics plugin) and alert on queue length and queue wait time, offline agent count, and agent pods failing to connect. A queue of 140 should have paged someone on Sunday, not been found on Monday."
        ],
        list: [
          "Pin agent images and the controller image in Git, and upgrade them together in one reviewed change.",
          "Keep agent tooling in config management or images, never installed by hand.",
          "Add a canary job per label that runs every hour and alerts if it cannot get an executor."
        ]
      }
    ]
  },
  {
    id: "pb-m9-gitlab-dag-oidc-deploy",
    type: "implement",
    diff: "M",
    title: "Write a GitLab pipeline with a DAG, OIDC deploys to AWS and a protected production environment",
    tags: ["gitlab-ci", "oidc", "aws", "ci-cd", "environments"],
    prompt: "A monorepo on GitLab.com (Premium) has api/ (a Go service packaged as a container and run as an AWS Lambda function) and web/ (a Node single page app served from S3). Today the pipeline is strictly staged and takes 22 minutes because web tests wait for the api build, and it deploys with AWS access keys stored in CI variables. Write a .gitlab-ci.yml that: creates only one pipeline per push (MR pipelines for MRs, branch pipelines otherwise), runs api and web chains in parallel with needs, deploys to staging automatically from main, deploys to production only manually through a protected environment with one approval, uses OIDC with separate IAM roles for staging and production, and never runs two production deploys at once. Also write the IAM trust policy for the production role.",
    hints: [
      "Put the OIDC setup in a hidden job and extend it, so build and deploy jobs share it.",
      "AWS CLI can assume a role by itself if AWS_ROLE_ARN and AWS_WEB_IDENTITY_TOKEN_FILE are set.",
      "Protected environments and approvals are configured in project settings, not YAML; the YAML only names the environment. resource_group handles one-at-a-time."
    ],
    solution: [
      {
        h: "Approach",
        p: [
          "Four chains: api test, api build plus image, web test, web build. needs lets each chain run independently, so the slow web build no longer blocks api work. A hidden .aws-oidc job holds id_tokens and writes the token to a file; jobs that talk to AWS extend it and set their own AWS_ROLE_ARN. Build jobs run on MRs and main, image push and deploys only on main.",
          "Production is a manual job on the production environment with resource_group: production. In Settings, CI/CD, Protected environments, protect production, allow the release managers group to deploy and require one approval. Then even a maintainer cannot run the job until someone approves it in the UI, and the approval is recorded with the deployment."
        ]
      },
      {
        h: "Reference .gitlab-ci.yml",
        p: [
          "ECR_REGISTRY, the role ARNs and the bucket names are plain (not secret) CI variables or literals; no AWS keys exist anywhere. The image push uses a third role that can only push to the ECR repository."
        ],
        code: {
          lang: "yaml",
          src: [
            "workflow:",
            "  rules:",
            "    - if: $CI_PIPELINE_SOURCE == 'merge_request_event'",
            "    - if: $CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS",
            "      when: never",
            "    - if: $CI_COMMIT_BRANCH",
            "",
            "default: { interruptible: true }",
            "variables:",
            "  AWS_REGION: eu-west-1",
            "  ECR_REGISTRY: 123456789012.dkr.ecr.eu-west-1.amazonaws.com",
            "stages: [test, build, package, deploy]",
            "",
            ".aws-oidc:",
            "  id_tokens: { AWS_ID_TOKEN: { aud: https://gitlab.com } }",
            "  variables:",
            "    AWS_WEB_IDENTITY_TOKEN_FILE: /tmp/web-identity-token",
            "    AWS_ROLE_SESSION_NAME: gl-$CI_PROJECT_ID-$CI_JOB_ID",
            "  before_script: ['echo \"$AWS_ID_TOKEN\" > \"$AWS_WEB_IDENTITY_TOKEN_FILE\"']",
            "",
            ".main-only: { rules: [{ if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH }] }",
            "",
            "api-test:",
            "  stage: test",
            "  image: golang:1.24",
            "  needs: []",
            "  script: [cd api, go vet ./..., go test ./...]",
            "",
            "api-build:",
            "  stage: build",
            "  image: golang:1.24",
            "  needs: []",
            "  script: [cd api, CGO_ENABLED=0 go build -o ../dist/bootstrap ./cmd/api]",
            "  artifacts: { paths: [dist/bootstrap], expire_in: 1 day }",
            "",
            "web-test:",
            "  stage: test",
            "  image: node:22",
            "  needs: []",
            "  cache: { key: { files: [web/package-lock.json] }, paths: [web/.npm] }",
            "  script: [cd web, npm ci --cache .npm, npm test]",
            "",
            "web-build:",
            "  stage: build",
            "  image: node:22",
            "  needs: []",
            "  cache: { key: { files: [web/package-lock.json] }, paths: [web/.npm], policy: pull }",
            "  script: [cd web, npm ci --cache .npm, npm run build]",
            "  artifacts: { paths: [web/dist], expire_in: 1 week }",
            "",
            "api-image:",
            "  extends: [.aws-oidc, .main-only]",
            "  stage: package",
            "  image: docker:latest",
            "  services: [docker:dind]",
            "  needs: [api-test, api-build]",
            "  variables: { AWS_ROLE_ARN: arn:aws:iam::123456789012:role/orders-ecr-push }",
            "  script:",
            "    - apk add --no-cache aws-cli",
            "    - aws ecr get-login-password | docker login -u AWS --password-stdin $ECR_REGISTRY",
            "    - docker build -t $ECR_REGISTRY/orders-api:$CI_COMMIT_SHA -f api/Dockerfile .",
            "    - docker push $ECR_REGISTRY/orders-api:$CI_COMMIT_SHA",
            "",
            ".deploy:",
            "  extends: [.aws-oidc, .main-only]",
            "  stage: deploy",
            "  image: { name: amazon/aws-cli:latest, entrypoint: [''] }",
            "  interruptible: false                # never cancel a deploy halfway",
            "  script:",
            "    - aws lambda update-function-code --function-name orders-api-$TARGET",
            "        --image-uri $ECR_REGISTRY/orders-api:$CI_COMMIT_SHA",
            "    - aws lambda wait function-updated --function-name orders-api-$TARGET",
            "    - aws s3 sync web/dist s3://orders-web-$TARGET --delete",
            "",
            "deploy-staging:",
            "  extends: .deploy",
            "  needs: [api-image, web-build]",
            "  variables: { TARGET: staging, AWS_ROLE_ARN: arn:aws:iam::123456789012:role/orders-deploy-staging }",
            "  environment: { name: staging, url: https://staging.orders.example.com }",
            "  resource_group: staging",
            "",
            "deploy-production:",
            "  extends: .deploy",
            "  needs: [deploy-staging, web-build]",
            "  variables: { TARGET: prod, AWS_ROLE_ARN: arn:aws:iam::210987654321:role/orders-deploy-prod }",
            "  environment: { name: production, url: https://orders.example.com, deployment_tier: production }",
            "  resource_group: production",
            "  rules:",
            "    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH",
            "      when: manual                     # plus protected environment approval"
          ]
        }
      },
      {
        h: "IAM trust policy for the production role",
        p: [
          "Create the OIDC identity provider for https://gitlab.com in the production account once, with audience https://gitlab.com. The trust policy checks both the audience and the sub claim, so only pipelines on the main branch of this exact project can assume the role. Feature branches, forks and other projects present a different sub and are refused. The role's permission policy then allows only lambda:UpdateFunctionCode and lambda:GetFunction on the one function, and s3:ListBucket, PutObject and DeleteObject on the one bucket."
        ],
        code: {
          lang: "json",
          src: [
            "{",
            "  \"Version\": \"2012-10-17\",",
            "  \"Statement\": [{",
            "    \"Effect\": \"Allow\",",
            "    \"Principal\": { \"Federated\": \"arn:aws:iam::210987654321:oidc-provider/gitlab.com\" },",
            "    \"Action\": \"sts:AssumeRoleWithWebIdentity\",",
            "    \"Condition\": {",
            "      \"StringEquals\": {",
            "        \"gitlab.com:aud\": \"https://gitlab.com\",",
            "        \"gitlab.com:sub\": \"project_path:acme/orders:ref_type:branch:ref:main\"",
            "      }",
            "    }",
            "  }]",
            "}"
          ]
        }
      },
      {
        h: "Why it is built this way, and what to check",
        p: [
          "Each chain starts at pipeline creation with needs: [], so total time becomes the longest chain rather than the sum of stages. Cache speeds up npm and may be empty; the built web/dist and the binary are artifacts because later jobs must receive them. Deploy jobs are not interruptible, so a new push cannot cancel a half-finished production deploy, and resource_group serialises deploys per environment.",
          "Security layers stack: the IAM trust policy limits who can assume the role, main is a protected branch, the production environment needs an approval from a different person, and the role can touch only the one function and bucket. Mark main protected and restrict who can push and merge, otherwise anyone who can push to main satisfies the sub condition."
        ],
        list: [
          "Test: push a feature branch with an open MR and confirm one pipeline without image or deploy jobs.",
          "Test: on main, staging deploys automatically and production waits for approval; a second production run waits in the resource group.",
          "Test: temporarily change the production job to run on a feature branch and confirm AWS rejects the AssumeRoleWithWebIdentity call.",
          "Free tier variant: no protected environments or approvals, so rely on a manual job, protected branch, protected runner tagged prod-deploy, and the IAM sub condition."
        ]
      }
    ]
  }
]);
