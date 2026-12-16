window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  id: "m9",
  order: 9,
  title: "Enterprise CI/CD and configuration",
  blurb: "The tools you meet at large companies but rarely in tutorials: Jenkins with shared libraries and Kubernetes agents, GitLab CI beyond the basics, quality gates that block bad code without blocking everyone, and Ansible run at scale with tested roles, execution environments and safe rolling updates.",
  lessons: [
    {
      id: "jenkins-pipelines",
      title: "Jenkins pipelines in the enterprise",
      mins: 150,
      summary: "Understand how Jenkins is built and why so many enterprises still run it. You will write declarative Jenkinsfiles with parallel stages, conditions and safe credential use, scale them with multibranch jobs and shared libraries, run builds on throwaway Kubernetes pods, manage Jenkins itself as code, harden and back it up, and plan a migration off it.",
      sections: [
        {
          h: "Why Jenkins still runs half the enterprise, and how it is built",
          p: [
            "Jenkins is a self-hosted, open-source automation server with roughly two thousand plugins. Enterprises keep it for practical reasons: it runs fully on-premises or in air-gapped networks, it already holds hundreds or thousands of jobs, there is a plugin for almost every legacy tool (Perforce, mainframe deploys, old test frameworks), and there is no per-minute bill. The cost is that you operate it: upgrades, plugins, security and capacity are your problem.",
            "The controller is a single Java process. It serves the UI and API, stores configuration and build history on disk in JENKINS_HOME, schedules the build queue and holds credentials. Open-source Jenkins runs one active controller, so it is not highly available; you plan for fast restore instead. Agents are the machines that run builds. Each agent offers a number of executors, which are build slots, and carries labels such as linux, docker or gpu that jobs use to pick where they run.",
            "Agents connect in two ways. SSH agents: the controller logs into the machine and starts the agent process. Inbound agents: the agent starts on the machine and dials the controller, either on the TCP agent port (50000 by default) or over WebSocket on the normal HTTPS port, which is easier through firewalls and proxies. Set the controller's own executors to zero. A build running on the controller can read JENKINS_HOME, including encrypted secrets and their keys."
          ],
          list: [
            "Controller: UI, API, queue, config, credentials, build history. Protect it like a production database.",
            "Agent and executor: where work runs. Prefer many small throwaway agents over a few large long-lived ones.",
            "Label: a tag on agents. A job asking for linux and docker runs only where both labels exist.",
            "Current LTS lines need Java 21 or newer on the controller and on agents; an agent still on an older JDK will not connect after an upgrade."
          ]
        },
        {
          h: "Declarative Jenkinsfile: stages, parallel, when, post and credentials",
          p: [
            "A Jenkinsfile lives in the repo and defines the pipeline as code. Use the declarative syntax (pipeline { ... }) for nearly everything. It is validated before it runs, it maps cleanly to the stage view, and it has built-in blocks for conditions, parallelism and cleanup. Scripted pipeline (raw Groovy in node { }) is more flexible but much easier to get wrong.",
            "The building blocks: agent picks where to run; options sets timeouts, log rotation and concurrency; environment sets variables; stages hold steps; when skips a stage unless a condition holds (branch, tag, changeRequest, changeset, expression), and beforeAgent true evaluates it before grabbing an agent; parallel runs sibling stages at once; post runs on always, success, failure, unstable or cleanup.",
            "Credentials are stored encrypted in Jenkins and bound into a step only for as long as needed. Use withCredentials or credentials() in environment, and always pass secrets to sh in single quotes. With single quotes the shell expands the variable at run time. With double quotes Groovy interpolates the secret into the command string, where it can leak into logs and process listings, and Jenkins warns you about it. Bound secrets are masked as **** in console output, but masking is best effort: base64 or split strings can slip through."
          ],
          code: {
            lang: "groovy",
            src: [
              "pipeline {",
              "  agent { label 'linux' }",
              "  options {",
              "    timeout(time: 30, unit: 'MINUTES')            // kill hung builds",
              "    buildDiscarder(logRotator(numToKeepStr: '30'))  // keep JENKINS_HOME small",
              "    disableConcurrentBuilds()",
              "  }",
              "  environment { IMAGE = \"registry.example.com/team/app\" }",
              "  stages {",
              "    stage('Checks') {",
              "      parallel {",
              "        stage('Unit') { steps { sh 'make test-unit' } }",
              "        stage('Lint') { steps { sh 'make lint' } }",
              "      }",
              "    }",
              "    stage('Build') { steps { sh 'docker build -t $IMAGE:$GIT_COMMIT .' } }",
              "    stage('Publish') {",
              "      when { beforeAgent true; branch 'main' }",
              "      steps {",
              "        withCredentials([usernamePassword(credentialsId: 'registry-creds',",
              "            usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')]) {",
              "          // single quotes: the shell expands the secret, Groovy never sees it",
              "          sh 'echo \"$REG_PASS\" | docker login registry.example.com -u \"$REG_USER\" --password-stdin'",
              "          sh 'docker push $IMAGE:$GIT_COMMIT'",
              "        }",
              "      }",
              "    }",
              "  }",
              "  post {",
              "    always  { junit allowEmptyResults: true, testResults: 'reports/*.xml' }",
              "    failure { echo 'send a chat or email notification here' }",
              "    cleanup { cleanWs() }   // Workspace Cleanup plugin",
              "  }",
              "}"
            ]
          }
        },
        {
          h: "Multibranch pipelines and shared libraries",
          p: [
            "A Multibranch Pipeline job points at one repository. Jenkins scans it, creates a child job for every branch and pull request that contains a Jenkinsfile, and deletes them when the branch goes away. An Organization Folder goes one level higher and scans every repo in a GitHub org or Bitbucket project. Configure webhooks so builds start on push instead of waiting for periodic scans, and inside the pipeline use BRANCH_NAME and CHANGE_ID to tell branch builds from PR builds.",
            "With fifty repos, copy-pasted Jenkinsfiles drift fast. A shared library is a Git repo loaded into pipelines: vars/ holds global steps (each file becomes a step named after it), src/ holds Groovy classes and resources/ holds files such as script templates. Pin the version with @Library('ci-lib@v3') so a library change cannot break every team at once, and release the library like any other product with tags and a changelog.",
            "Libraries configured as global trusted libraries run outside the Groovy sandbox, so anyone who can push to that repo can run code on the controller. Protect it with branch protection and reviews. Keep the Groovy thin: Jenkins pipeline code runs in a special continuation-passing interpreter that is slow, must serialize its state and has many sharp edges. Put real logic in shell scripts, Makefiles or containers and let the library orchestrate."
          ],
          code: {
            lang: "groovy",
            src: [
              "// vars/standardPipeline.groovy in the ci-lib repo",
              "def call(Map cfg = [:]) {",
              "  pipeline {",
              "    agent { label cfg.get('label', 'linux') }",
              "    options { timeout(time: cfg.get('timeoutMin', 30), unit: 'MINUTES') }",
              "    stages {",
              "      stage('Test')  { steps { sh cfg.get('testCmd', 'make test') } }",
              "      stage('Build') { steps { sh 'make build' } }",
              "      stage('Deploy dev') {",
              "        when { branch 'main' }",
              "        steps { sh './deploy.sh dev' }",
              "      }",
              "    }",
              "  }",
              "}",
              "",
              "// Jenkinsfile in each app repo: two lines instead of eighty",
              "@Library('ci-lib@v3') _",
              "standardPipeline(testCmd: 'pytest -q', timeoutMin: 20)"
            ]
          }
        },
        {
          h: "Ephemeral agents on Kubernetes",
          p: [
            "Long-lived agent VMs collect junk: leftover workspaces, tool versions installed by hand, Docker caches and credentials from earlier builds. They also sit idle most of the day. The Kubernetes plugin fixes both. For each build Jenkins creates a pod from a pod template, the pod's jnlp container connects back as an inbound agent, the build runs, and the pod is deleted. Every build starts clean, and capacity follows demand through the cluster autoscaler.",
            "A pod template can hold several containers. The jnlp container talks to the controller, and your tool containers (python, maven, node, a scanner) do the work. Use container('name') { } to run steps inside a given container, or set defaultContainer. Define templates inline in the Jenkinsfile as pod YAML, or centrally in Jenkins configuration so teams inherit approved images and resource limits. Always set CPU and memory requests, or builds will be packed onto nodes and starve each other.",
            "Throwaway agents lose local caches, so plan for that. Point package managers at an internal proxy (Nexus, Artifactory) or a remote cache, or mount a shared cache volume carefully. Do not mount the host Docker socket to build images: that gives the build root on the node. Use rootless BuildKit or Buildah in the pod instead; the original Kaniko repository was archived by Google in 2025, so avoid starting new work on it. Outside Kubernetes, the EC2 and Docker cloud plugins give the same throwaway pattern on VMs or containers."
          ],
          code: {
            lang: "groovy",
            src: [
              "pipeline {",
              "  agent {",
              "    kubernetes {",
              "      defaultContainer 'python'",
              "      yaml '''",
              "apiVersion: v1",
              "kind: Pod",
              "spec:",
              "  containers:",
              "    - name: python",
              "      image: python:3.12-slim",
              "      command: [sleep]",
              "      args: [infinity]",
              "      resources:",
              "        requests: { cpu: 500m, memory: 512Mi }",
              "        limits: { memory: 1Gi }",
              "'''",
              "    }",
              "  }",
              "  stages {",
              "    stage('Test') {",
              "      steps {",
              "        sh 'pip install -r requirements.txt && pytest -q --junitxml=reports/unit.xml'",
              "      }",
              "    }",
              "  }",
              "  post { always { junit 'reports/*.xml' } }",
              "}"
            ]
          }
        },
        {
          h: "Configuration as Code, plugin sprawl and security hardening",
          p: [
            "A Jenkins configured by clicking is a snowflake nobody can rebuild. Configuration as Code (the JCasC plugin) loads controller settings from YAML: security realm, authorization, clouds and pod templates, tools, global libraries and credentials. Point CASC_JENKINS_CONFIG at a file or folder, inject secrets through environment variables or mounted files, and reload from the UI or API. Pair it with a custom controller image that installs a pinned plugin list with jenkins-plugin-cli, and with Job DSL or seed jobs for the jobs themselves. Then the whole controller is Git plus a backup of build history.",
            "Plugins are Jenkins' strength and its biggest risk. Every plugin runs inside the controller with full access, many are maintained by one volunteer or abandoned, and upgrades break when plugin dependencies disagree. Treat the plugin list like a dependency manifest: keep it short, remove unused plugins, check the plugin health score and security advisories, and upgrade core and plugins together in a staging copy before production.",
            "Hardening checklist: SSO through OIDC, SAML or LDAP with matrix or role-based authorization, and no anonymous read. Zero executors on the controller. Credentials scoped to folders so one team cannot use another team's keys. Lock down the Script Console and script approvals, because the Script Console is effectively root on the controller. Keep CSRF protection on, put the controller behind TLS, and follow the LTS line with its security fixes instead of letting it rot for a year."
          ],
          code: {
            lang: "yaml",
            src: [
              "# jenkins.yaml loaded via CASC_JENKINS_CONFIG",
              "jenkins:",
              "  systemMessage: \"Managed by JCasC. UI changes will be overwritten.\"",
              "  numExecutors: 0                     # nothing builds on the controller",
              "  securityRealm:",
              "    local:",
              "      allowsSignup: false",
              "      users:",
              "        - id: admin",
              "          password: ${ADMIN_PASSWORD}  # injected from env, never in Git",
              "  authorizationStrategy:",
              "    loggedInUsersCanDoAnything:",
              "      allowAnonymousRead: false",
              "  clouds:",
              "    - kubernetes:",
              "        name: k8s",
              "        namespace: jenkins-agents",
              "        jenkinsUrl: http://jenkins.jenkins.svc:8080",
              "        containerCapStr: \"50\"         # max concurrent agent pods",
              "credentials:",
              "  system:",
              "    domainCredentials:",
              "      - credentials:",
              "          - string:",
              "              scope: GLOBAL",
              "              id: sonar-token",
              "              secret: ${SONAR_TOKEN}",
              "unclassified:",
              "  location:",
              "    url: https://jenkins.example.com/"
            ]
          }
        },
        {
          h: "Backups, upgrades, and migrating off Jenkins",
          p: [
            "JENKINS_HOME holds everything: config.xml files for the controller and every job, build logs and history, plugins, and credentials encrypted with keys in the secrets folder. Back up secrets/master.key and the other key files separately and securely. Without them the credentials in a restored backup are unreadable. Skip workspaces and caches, which are large and disposable. Use volume snapshots or a backup plugin, and test a restore on a spare machine at least once a quarter. If configuration lives in JCasC and Jenkinsfiles, restore mostly means rebuilding the image and restoring history.",
            "Upgrades follow the LTS line: a new baseline roughly every twelve weeks with point releases in between. Read the upgrade guide for each baseline, because some change the Java requirement or remove old APIs. Upgrade a staging copy restored from last night's backup, run a few representative pipelines, then upgrade production in a maintenance window.",
            "Many companies are moving to GitHub Actions or GitLab CI to stop operating a controller. Start with an inventory: export job configs through the API or Script Console, then sort jobs into simple freestyle shell jobs, pipelines with shared libraries, and jobs that depend on unusual plugins. GitHub Actions Importer (gh actions-importer audit and dry-run) converts many Jenkins jobs automatically and reports what it cannot convert. Migrate in waves, run old and new side by side for a few weeks, then freeze and archive the Jenkins jobs."
          ],
          list: [
            "stage and steps map to jobs and steps (GitHub Actions) or jobs in stages (GitLab).",
            "Agent labels map to runs-on labels or runner tags.",
            "Jenkins credentials map to CI secrets, or better, to OIDC federation with the cloud so no long-lived keys exist.",
            "Shared libraries map to reusable workflows and composite actions, or GitLab CI/CD components.",
            "post { always } maps to if: always() or GitLab after_script and when: always jobs."
          ]
        }
      ],
      cheats: [
        ["numExecutors: 0", "No builds on the controller; all work goes to agents"],
        ["agent { label 'linux && docker' }", "Run on an agent that has both labels"],
        ["when { beforeAgent true; branch 'main' }", "Skip the stage off main, without first allocating an agent"],
        ["environment { X = credentials('id') }", "Bind a credential; username-password also sets X_USR and X_PSW"],
        ["withCredentials([...]) { sh '...' }", "Expose a secret only inside the block, masked in logs; use single-quoted sh"],
        ["@Library('ci-lib@v3') _", "Load a pinned version of a shared library"],
        ["container('maven') { ... }", "Run steps in a named container of the Kubernetes agent pod"],
        ["CASC_JENKINS_CONFIG", "Path or URL of the JCasC YAML that configures the controller"],
        ["jenkins-plugin-cli --plugin-file plugins.txt", "Install a pinned plugin list into a custom controller image"],
        ["JENKINS_HOME/secrets/", "Keys that decrypt stored credentials; back up separately and securely"],
        ["Replay", "Rerun a pipeline with an edited Jenkinsfile without committing, good for debugging"],
        ["gh actions-importer audit jenkins", "Inventory Jenkins jobs and estimate how much converts to GitHub Actions"]
      ],
      lab: {
        goal: "Run Jenkins LTS in Docker with a separate inbound agent, then build and test a small Python app from a Jenkinsfile with parallel stages, JUnit results and a masked credential. Needs only Docker and a free GitHub account.",
        steps: [
          "Create a network and start the controller: docker network create jenkins, then docker run -d --name jenkins --network jenkins -p 8080:8080 -v jenkins_home:/var/jenkins_home jenkins/jenkins:lts-jdk21. Get the unlock password with docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword, open http://localhost:8080 and install the suggested plugins.",
          "Build an agent image with Python. Write a Dockerfile: FROM jenkins/inbound-agent:latest-jdk21, then USER root, RUN apt-get update and apt-get install -y python3 python3-venv, then USER jenkins. Build it with docker build -t py-agent .",
          "In Manage Jenkins, Nodes, create a permanent node named agent1 with label python, remote root /home/jenkins/agent and launch method 'Launch agent by connecting it to the controller'. Copy the secret from the node page and start it: docker run -d --name agent1 --network jenkins -e JENKINS_URL=http://jenkins:8080 -e JENKINS_AGENT_NAME=agent1 -e JENKINS_SECRET=THE_SECRET -e JENKINS_WEB_SOCKET=true py-agent. Then set the built-in node's executors to 0.",
          "Create a small public GitHub repo with app.py (a function add(a, b)), test_app.py with two pytest tests, requirements.txt containing pytest, and a Jenkinsfile with agent { label 'python' }, a Setup stage running python3 -m venv .venv and .venv/bin/pip install -r requirements.txt, and a parallel block with stages Test (.venv/bin/pytest --junitxml=reports/unit.xml) and Lint (python3 -m py_compile app.py).",
          "Add post { always { junit 'reports/*.xml' } } to the Jenkinsfile. Create a Multibranch Pipeline job pointing at the repo's HTTPS URL and let it scan. The main branch should build on agent1.",
          "Add a Secret text credential with id demo-token. Add a stage with withCredentials([string(credentialsId: 'demo-token', variable: 'TOKEN')]) { sh 'echo token length is ${#TOKEN}; echo $TOKEN' }. Run it and look at the console output.",
          "Break a test, push, and watch the build turn yellow or red with the failing test listed. Then create a branch, push it, and run Scan Multibranch Pipeline Now to see a second branch job appear."
        ],
        check: "The build runs on agent1, not on the built-in node; the test result trend shows your tests; the console prints the token length but shows **** where the token itself would appear; a failing test marks the build unstable or failed; and the new branch gets its own job automatically."
      },
      interview: [
        {
          q: "Why do so many large companies still run Jenkins, and what does it cost them?",
          a: "Jenkins runs anywhere including air-gapped networks, has a plugin for almost every legacy tool, already holds years of jobs, and has no per-minute bill. Those are real reasons, especially in regulated or on-premises shops. The cost is operational: someone must patch the controller and plugins, scale agents, manage backups and keep up with security advisories. Because open-source Jenkins has a single controller, it is also a single point of failure for delivery. I would keep Jenkins when those constraints are real and invest in JCasC, ephemeral agents and shared libraries, and plan a migration when the main driver is just inertia."
        },
        {
          q: "How do you keep secrets safe in a Jenkins pipeline?",
          a: "Store them as Jenkins credentials scoped to the folder that needs them, never in the Jenkinsfile or job config. Bind them only for the step that needs them with withCredentials, and pass them to sh in single quotes so the shell expands them, not Groovy, which avoids leaking them into the command string. Masking in logs is best effort, so never echo or transform secrets. Better still, avoid long-lived cloud keys entirely by using OIDC federation or short-lived tokens from Vault. Finally, restrict who can edit pipelines and the Script Console, because anyone with those powers can read any credential."
        },
        {
          q: "What is a Jenkins shared library and what are the pitfalls?",
          a: "It is a Git repo of reusable pipeline code: global steps in vars/, classes in src/, and files in resources/. Teams load it with @Library and can reduce a Jenkinsfile to a couple of lines. The pitfalls: trusted global libraries run outside the sandbox, so the repo must be protected like production code; unpinned versions let one change break every pipeline; and pipeline Groovy is interpreted in a special serializable mode that is slow and surprising. I pin versions, release the library with tags, keep Groovy thin, and put real logic in scripts or containers."
        },
        {
          q: "Builds wait in the queue for a long time. How do you scale Jenkins?",
          a: "First check why they are queued: the queue tooltip shows whether jobs are waiting for a label nobody offers, for executors, or for a throttle. Then scale agents, not the controller. Move to ephemeral agents through the Kubernetes or EC2 plugins so capacity grows with demand, set realistic pod resources, and set the cloud's container cap high enough. Reduce load on the controller with fewer long-polling jobs, webhooks instead of SCM polling, log rotation and fewer heavy plugins. If one controller is still overloaded, split by business unit into several controllers rather than building one giant one."
        },
        {
          q: "How would you approach migrating 300 Jenkins jobs to GitHub Actions?",
          a: "Inventory first: export job definitions, group them by type and plugin use, and find jobs that are dead or duplicated, which is often a third. Run GitHub Actions Importer audit to estimate automatic conversion, and design the target patterns first: reusable workflows for common pipelines, OIDC to the cloud instead of stored keys, and self-hosted runners where network access requires it. Migrate a pilot team, fix the templates, then move in waves with both systems running in parallel until results match. Finish by freezing Jenkins jobs, archiving build history that compliance needs, and shutting the controller down."
        }
      ],
      quiz: [
        {
          q: "Why should the Jenkins controller have zero executors?",
          options: [
            "Executors on the controller are not supported in LTS",
            "It makes the UI load faster",
            "Builds on the controller can read JENKINS_HOME, including credentials and their keys",
            "Agents refuse to connect if the controller has executors"
          ],
          answer: 2,
          why: "A build running on the controller has file access to JENKINS_HOME and secrets, so a malicious or careless pipeline can steal every credential. Controller executors are supported and do not block agents, and UI speed is not the main reason."
        },
        {
          q: "Which sh call handles a bound password correctly?",
          options: [
            "sh 'echo \"$REG_PASS\" | docker login -u \"$REG_USER\" --password-stdin registry.example.com'",
            "sh \"docker login -u ${REG_USER} -p ${REG_PASS} registry.example.com\"",
            "echo REG_PASS then pass it as a build parameter",
            "Write the password into the Jenkinsfile environment block"
          ],
          answer: 0,
          why: "Single quotes let the shell expand the variable at run time, and --password-stdin keeps it off the command line. Double quotes make Groovy interpolate the secret into the command string, and hard-coding or echoing it leaks it."
        },
        {
          q: "You want every build to start on a clean machine and capacity to follow demand. What fits best?",
          options: [
            "Add more executors to the existing VM agents",
            "Run builds on the controller",
            "Use a shared NFS workspace for all agents",
            "Use the Kubernetes plugin so each build gets its own pod that is deleted afterwards"
          ],
          answer: 3,
          why: "Pod-per-build agents give a clean environment every time and scale with the cluster. More executors on old VMs keep the drift, controller builds are a security risk, and shared workspaces make builds interfere with each other."
        },
        {
          q: "You restore JENKINS_HOME from backup on a new server and all stored credentials fail to decrypt. What was most likely missing?",
          options: [
            "The workspace folder",
            "The secrets folder with master.key and related key files",
            "The plugins folder",
            "The build logs"
          ],
          answer: 1,
          why: "Credentials are encrypted with keys in JENKINS_HOME/secrets, so they must be backed up together, and securely. Workspaces and logs are not needed for decryption, and plugins can be reinstalled."
        }
      ]
    },
    {
      id: "gitlab-ci-deep-dive",
      title: "GitLab CI deep dive",
      mins: 150,
      summary: "Go beyond a basic .gitlab-ci.yml. You will pick runner executors and autoscaling, build fast DAG pipelines with needs, control when pipelines and jobs run with rules, reuse config with includes and CI/CD components, split work into parent-child and multi-project pipelines, deploy with environments and OIDC to AWS, and use merge request pipelines, merge trains and the built-in security scanners.",
      sections: [
        {
          h: "Runners and executors",
          p: [
            "GitLab itself only schedules jobs. Runners execute them. A runner is the gitlab-runner process, registered at instance, group or project level, which polls GitLab for jobs that match its tags. On GitLab.com you can use the hosted runners (Free plans get a monthly quota of compute minutes) or register your own, which is common when jobs must reach private networks.",
            "The executor decides how a job runs. shell runs directly on the host: simple, but jobs share state and tools. docker runs each job in a fresh container from the job's image, the usual default. kubernetes creates a pod per job in a cluster, good if you already run Kubernetes and want autoscaling through the cluster. For autoscaling VMs, the older docker+machine executor is deprecated; use the docker-autoscaler or instance executors, which use fleeting plugins to grow and shrink AWS, Google Cloud or Azure instance groups.",
            "Register runners with a runner authentication token (it starts with glrt-) that you create in the UI or API when you create the runner. The old registration-token flow is deprecated. Use tags to route jobs (gpu, arm64, prod-deploy), lock deploy runners to specific projects and protected branches, and never run a privileged Docker executor that accepts jobs from forks or untrusted branches."
          ],
          list: [
            "concurrent in config.toml limits total jobs on one runner process; limit per runner entry caps each registration.",
            "Use separate runners for production deploys, with only the IAM access deploys need, and mark them protected so only protected branches can use them.",
            "Cache images on runners and use a registry mirror to avoid Docker Hub rate limits."
          ]
        },
        {
          h: "Stages vs needs, and rules that decide what runs",
          p: [
            "Stages run in order and every job in a stage waits for the whole previous stage. That is easy to read but slow: a quick API test waits for a slow web build. needs turns the pipeline into a DAG. A job starts as soon as the jobs it lists finish, regardless of stage, and only downloads artifacts from those jobs. needs: [] starts a job immediately. Mark a need optional when the needed job may be excluded by rules, or the pipeline will fail to be created.",
            "rules decides whether a job is added to the pipeline and how (on_success, manual, delayed, never). Rules are checked top to bottom, and the first match wins. Common conditions: if on predefined variables (CI_PIPELINE_SOURCE, CI_COMMIT_BRANCH, CI_COMMIT_TAG, CI_DEFAULT_BRANCH), changes on file paths, and exists on files. Prefer rules over the older only and except keywords, and do not mix them in one job.",
            "workflow:rules decides whether a pipeline is created at all. The classic problem is duplicate pipelines: a push to a branch with an open merge request triggers both a branch pipeline and an MR pipeline. The workflow below runs MR pipelines for MRs, branch pipelines only when no MR is open, and tag pipelines for releases."
          ],
          code: {
            lang: "yaml",
            src: [
              "workflow:",
              "  rules:",
              "    - if: $CI_PIPELINE_SOURCE == 'merge_request_event'",
              "    - if: $CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS",
              "      when: never                # the MR pipeline already covers this push",
              "    - if: $CI_COMMIT_BRANCH",
              "    - if: $CI_COMMIT_TAG",
              "",
              "stages: [build, test, deploy]",
              "",
              "build-api:",
              "  stage: build",
              "  script: make -C api build",
              "  artifacts: { paths: [api/dist/], expire_in: 1 week }",
              "  rules:",
              "    - changes: [api/**/*]",
              "",
              "build-web:",
              "  stage: build",
              "  script: make -C web build      # slow: 8 minutes",
              "",
              "test-api:",
              "  stage: test",
              "  needs: [{ job: build-api, optional: true }]   # starts when build-api ends",
              "  script: make -C api test",
              "",
              "lint:",
              "  stage: test",
              "  needs: []                       # no dependencies: start at once",
              "  script: make lint"
            ]
          }
        },
        {
          h: "Reuse: include, extends, and CI/CD components",
          p: [
            "include pulls YAML in from elsewhere: local (same repo), project (another repo at a ref), remote (a URL), template (GitLab's shipped templates) and component. extends merges a hidden job (name starting with a dot) into a job, and !reference copies a specific section, such as a list of script lines, from another job. Together they remove most copy-paste inside one repo.",
            "CI/CD components are the modern way to share pipeline config across projects. A component is a YAML file in a components project with a spec:inputs header that declares typed inputs with defaults. Projects include it by path and version, for example a semantic version tag, and pass inputs. Published component projects appear in the CI/CD Catalog so teams can discover them. Inputs are interpolated with the $[[ inputs.name ]] syntax when the pipeline is created, which is safer and clearer than passing variables around.",
            "Version components like a library. Consumers pin a tag or a major version, the platform team runs tests for the component project itself, and breaking changes go into a new major version. That is the GitLab equivalent of Jenkins shared libraries or GitHub reusable workflows."
          ],
          code: {
            lang: "yaml",
            src: [
              "# templates/python-test.yml in the acme/ci-components project",
              "spec:",
              "  inputs:",
              "    python_version:",
              "      default: '3.12'",
              "    stage:",
              "      default: test",
              "---",
              "python-test:",
              "  stage: $[[ inputs.stage ]]",
              "  image: python:$[[ inputs.python_version ]]-slim",
              "  script:",
              "    - pip install -r requirements.txt",
              "    - pytest --junitxml=report.xml",
              "  artifacts:",
              "    reports: { junit: report.xml }",
              "",
              "# .gitlab-ci.yml in an application project",
              "include:",
              "  - component: $CI_SERVER_FQDN/acme/ci-components/python-test@1.4.0",
              "    inputs: { python_version: '3.13' }",
              "  - local: ci/deploy.yml",
              "  - template: Jobs/Secret-Detection.gitlab-ci.yml"
            ]
          }
        },
        {
          h: "Parent-child and multi-project pipelines",
          p: [
            "A parent-child pipeline lets one pipeline trigger another pipeline in the same project from a different YAML file. Monorepos use it to give each service its own pipeline file and trigger it only when that service changes, keeping the parent small. Children can even be generated: one job writes YAML to an artifact and a trigger job runs it, which is how teams build pipelines from a list of changed modules or from Terraform workspaces.",
            "A multi-project pipeline triggers a pipeline in another project, for example an app pipeline that triggers the shared integration test suite or an infrastructure deploy. Pass data with variables. strategy: depend makes the trigger job wait for and mirror the downstream status, so the upstream pipeline fails if the downstream fails. Without it the trigger job succeeds as soon as the downstream pipeline is created.",
            "Use these tools deliberately. Every child pipeline adds scheduling overhead and makes the pipeline graph harder to follow. A good rule: split when parts of the repo are owned or released independently, not just because the file got long. For long files, use include first."
          ],
          code: {
            lang: "yaml",
            src: [
              "payments:",
              "  stage: build",
              "  trigger:",
              "    include: services/payments/.gitlab-ci.yml",
              "    strategy: depend           # parent waits and mirrors child status",
              "  rules:",
              "    - changes: [services/payments/**/*]",
              "",
              "generate-child:",
              "  stage: build",
              "  script: ./ci/generate-pipeline.sh > generated.yml   # one job per changed module",
              "  artifacts: { paths: [generated.yml] }",
              "",
              "run-generated:",
              "  stage: test",
              "  needs: [generate-child]",
              "  trigger:",
              "    include:",
              "      - artifact: generated.yml",
              "        job: generate-child",
              "    strategy: depend",
              "",
              "deploy-infra:",
              "  stage: deploy",
              "  variables: { APP_VERSION: $CI_COMMIT_SHORT_SHA }",
              "  trigger:",
              "    project: acme/platform/infra",
              "    branch: main",
              "    strategy: depend"
            ]
          }
        },
        {
          h: "Caching vs artifacts, environments, and OIDC deploys to AWS",
          p: [
            "Cache and artifacts look similar but solve different problems. Cache is a best-effort speed-up for dependencies (pip, npm, Maven downloads), keyed by something like the lock file, and a job must still work when the cache is missing. Artifacts are build outputs that later jobs must receive, such as compiled binaries, test reports and coverage files; they are uploaded to GitLab, passed along through needs or stages, and expire on a schedule. Never use cache to pass a build output between jobs.",
            "environment on a deploy job records deployments, so you get a history of what ran where, a link to the URL and one-click rollback to an earlier deployment. resource_group makes deploys to one environment run one at a time. Protected environments restrict who can deploy, and deployment approvals require named people to approve before the job runs; both are paid-tier features (Premium and up). On the Free tier, use manual jobs on protected branches, protected variables and protected runners.",
            "Do not store AWS keys in CI variables. With id_tokens, GitLab mints a short-lived signed JWT for the job with the audience you choose. AWS IAM trusts GitLab as an OIDC identity provider, and the role's trust policy checks the aud claim and the sub claim, which looks like project_path:acme/app:ref_type:branch:ref:main. Only the main branch of that project can assume the prod role, and the credentials expire within the hour."
          ],
          code: {
            lang: "yaml",
            src: [
              "deploy-prod:",
              "  stage: deploy",
              "  image: { name: amazon/aws-cli:latest, entrypoint: [''] }",
              "  id_tokens:",
              "    AWS_ID_TOKEN:",
              "      aud: https://gitlab.com            # must match the IAM OIDC provider audience",
              "  variables:",
              "    AWS_ROLE_ARN: arn:aws:iam::123456789012:role/gitlab-deploy-prod",
              "    AWS_ROLE_SESSION_NAME: gitlab-$CI_JOB_ID",
              "    AWS_WEB_IDENTITY_TOKEN_FILE: /tmp/web-identity-token",
              "  script:",
              "    - echo \"$AWS_ID_TOKEN\" > \"$AWS_WEB_IDENTITY_TOKEN_FILE\"   # CLI assumes the role itself",
              "    - aws sts get-caller-identity",
              "    - ./deploy.sh production",
              "  environment:",
              "    name: production",
              "    url: https://app.example.com",
              "  resource_group: production              # one prod deploy at a time",
              "  rules:",
              "    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH",
              "      when: manual"
            ]
          }
        },
        {
          h: "Merge request pipelines, merge trains and built-in security scanning",
          p: [
            "A merge request pipeline runs for the MR's source branch and has access to MR variables. A merged results pipeline goes further: it tests the result of merging the source into the target branch, so you catch breakage caused by changes that landed on main since the branch was cut. A merge train queues approved MRs and tests each one merged on top of the ones ahead of it, then merges them in order. Main never goes red from two MRs that were each fine alone. Merged results and merge trains are Premium features and need MR pipelines configured in workflow rules.",
            "GitLab ships CI templates for security scanning. Include Jobs/SAST.gitlab-ci.yml, Jobs/Secret-Detection.gitlab-ci.yml, Jobs/Dependency-Scanning.gitlab-ci.yml or Jobs/Container-Scanning.gitlab-ci.yml and the jobs appear with sensible rules, emitting standard JSON reports. On the Free tier the core SAST, secret detection and container scanning jobs run and you can download their reports. The MR security widget, vulnerability report, dependency scanning and security approval policies are Ultimate features.",
            "For enforcement across many projects, GitLab offers security policies that inject scans into every pipeline in a group, and pipeline execution policies that force compliance jobs to run even if a project's YAML omits them. Combine these with protected branches and required approvals so a team cannot simply delete the scan job from its own pipeline."
          ],
          list: [
            "Use interruptible: true on test jobs so a new push cancels the outdated pipeline and saves minutes.",
            "Set a sensible default: section for image, retry on runner_system_failure, and timeouts.",
            "Check the Pipeline editor's Validate and Full configuration tabs to see the merged YAML after includes and components."
          ]
        }
      ],
      cheats: [
        ["needs: [job-a]", "Start as soon as job-a finishes, ignoring stage order; download only its artifacts"],
        ["needs: []", "Start immediately at pipeline creation"],
        ["workflow: rules:", "Decide whether a pipeline is created at all; use it to stop duplicate branch and MR pipelines"],
        ["rules: - if / changes / exists", "First matching rule decides if and how a job is added; when: never excludes it"],
        ["include: component: path@version", "Use a versioned CI/CD component with typed inputs"],
        ["$[[ inputs.name ]]", "Interpolate a component input when the pipeline is created"],
        ["trigger: include / project + strategy: depend", "Start a child or downstream pipeline and mirror its status"],
        ["cache vs artifacts", "Cache speeds up dependency downloads and may be missing; artifacts carry required build outputs"],
        ["id_tokens: { NAME: { aud: ... } }", "Short-lived OIDC JWT for the job, exchanged for cloud credentials"],
        ["resource_group", "Allow only one job at a time for that group, e.g. one production deploy"],
        ["interruptible: true", "Job may be cancelled when a newer pipeline starts on the same ref"],
        ["gitlab-runner register --token glrt-...", "Register a runner with a runner authentication token"]
      ],
      lab: {
        goal: "On a free GitLab.com project with your own Docker-based runner, build a DAG pipeline with workflow rules, a CI/CD component-style include, a child pipeline and a manual deploy job tied to an environment. Optionally finish with OIDC to a free-tier AWS account.",
        steps: [
          "Create a blank project on gitlab.com. In Settings, CI/CD, Runners create a new project runner with tag local and copy its glrt- token. Start a runner: docker run -d --name gitlab-runner -v /var/run/docker.sock:/var/run/docker.sock -v gitlab-runner-config:/etc/gitlab-runner gitlab/gitlab-runner:latest, then docker exec -it gitlab-runner gitlab-runner register --non-interactive --url https://gitlab.com --token YOUR_TOKEN --executor docker --docker-image alpine:latest.",
          "Add a .gitlab-ci.yml with default: { tags: [local] } and the workflow rules from this lesson, plus four jobs: build-a and build-b in stage build (build-b does sleep 60), test-a with needs: [build-a], and lint with needs: []. Push and open the pipeline's job dependency view. Confirm test-a starts before build-b finishes.",
          "Move a job template into ci/templates/test.yml with a spec:inputs header (an input named greeting with a default) and include it with include: - local: ci/templates/test.yml and inputs. Use $[[ inputs.greeting ]] in the script and check the job log.",
          "Create child.yml with one job and add a trigger job in the parent using trigger: include: child.yml and strategy: depend. Make the child job fail with exit 1 and confirm the parent pipeline fails too. Then fix it.",
          "Add deploy-staging with environment: { name: staging, url: https://example.com } and rules that make it manual on the default branch. Run it twice and open Operate, Environments to see the deployment history and the re-deploy button.",
          "Open a merge request from a feature branch and confirm only one pipeline (the MR pipeline) runs for each push, not two.",
          "Optional OIDC: in AWS IAM add an OIDC identity provider for https://gitlab.com with audience https://gitlab.com, create a role whose trust policy requires gitlab.com:sub to equal project_path:YOUR_GROUP/YOUR_PROJECT:ref_type:branch:ref:main, then add the deploy-prod job from this lesson with only aws sts get-caller-identity in the script."
        ],
        check: "The pipeline graph shows test-a and lint running before the build stage completes; the child pipeline failure turns the parent red; the staging environment lists several deployments; an MR push creates exactly one pipeline; and, if you did the OIDC step, aws sts get-caller-identity prints the assumed role ARN with no access keys stored anywhere in GitLab."
      },
      interview: [
        {
          q: "What is the difference between stages and needs in GitLab CI?",
          a: "Stages run strictly in order and every job waits for the entire previous stage, which is simple but makes fast jobs wait for slow ones. needs builds a directed acyclic graph: a job starts as soon as the specific jobs it depends on finish, and it only downloads their artifacts. On a monorepo this often cuts pipeline time substantially because independent chains run in parallel. The trade-off is readability, so I keep stages for visual grouping and add needs for speed, using optional needs where rules may skip the upstream job."
        },
        {
          q: "How do you stop GitLab from running duplicate pipelines for the same push?",
          a: "Duplicates happen when a push to a branch with an open MR creates both a branch pipeline and a merge request pipeline. I add workflow:rules that create MR pipelines for merge_request_event, skip branch pipelines when CI_OPEN_MERGE_REQUESTS is set, and otherwise allow branch and tag pipelines. GitLab also ships workflow templates that do the same. Then job-level rules only decide which jobs run inside that one pipeline."
        },
        {
          q: "How would you deploy from GitLab CI to AWS without storing access keys?",
          a: "Use OIDC. Register GitLab as an IAM OIDC identity provider, and create a role whose trust policy checks the audience and the sub claim, for example project_path:acme/app:ref_type:branch:ref:main, so only the main branch of that project can assume it. In the job, request a token with id_tokens and either pass it to sts assume-role-with-web-identity or write it to a file and set AWS_ROLE_ARN and AWS_WEB_IDENTITY_TOKEN_FILE. The credentials last an hour at most and nothing long-lived exists to leak. I combine this with protected branches, protected environments where available, and a dedicated runner for prod deploys."
        },
        {
          q: "When would you use parent-child pipelines versus multi-project pipelines?",
          a: "Parent-child pipelines are for one project: a monorepo where each service has its own pipeline file triggered by path changes, or dynamic pipelines generated from data. Multi-project pipelines cross project boundaries, for example an app pipeline triggering an integration test suite or an infra repo deploy owned by another team. In both I use strategy: depend when the upstream should reflect downstream success. I avoid splitting just because the YAML is long; includes and components handle that with less overhead."
        },
        {
          q: "What problem do merge trains solve?",
          a: "Two MRs can each pass on their own and still break main when combined, because each was tested against an older main. Merged results pipelines test the source merged with the current target, which helps, but main can still move during the pipeline. A merge train orders approved MRs and tests each one merged on top of the ones ahead of it, merging only when that combined result passes. If one fails, it drops out and the train rebuilds behind it. It costs more pipeline minutes, so it pays off on busy repos where a red main blocks many people."
        }
      ],
      quiz: [
        {
          q: "Which job runs immediately when the pipeline is created, regardless of stage?",
          options: [
            "A job with when: always",
            "A job with needs: []",
            "A job in the first stage only",
            "A job with interruptible: true"
          ],
          answer: 1,
          why: "needs: [] means the job depends on nothing and starts immediately. when: always is about running after failures, stage position still waits on earlier stages, and interruptible concerns cancellation."
        },
        {
          q: "A job needs the compiled binary produced by an earlier job. What should carry it?",
          options: [
            "cache with a key on the branch name",
            "A CI/CD variable",
            "The runner's local disk",
            "artifacts on the producing job, received through needs or stage order"
          ],
          answer: 3,
          why: "Artifacts are the guaranteed hand-off for build outputs. Cache is best effort and may be missing, variables are not for files, and the next job may run on a different runner."
        },
        {
          q: "In an AWS role trust policy for GitLab OIDC, what limits the role to the main branch of one project?",
          options: [
            "A condition on the sub claim such as project_path:acme/app:ref_type:branch:ref:main",
            "A condition on the job's runner tags",
            "Setting the role's maximum session duration to one hour",
            "Storing the role ARN as a protected variable"
          ],
          answer: 0,
          why: "The sub claim encodes project path, ref type and ref, so matching it restricts who can assume the role. Runner tags are not in the token, session duration only limits lifetime, and a protected variable hides the ARN but does not stop another project from presenting its own token."
        },
        {
          q: "A parent pipeline triggers a child with trigger: include but no strategy. The child fails. What does the parent show?",
          options: [
            "The parent fails",
            "The parent waits forever",
            "The trigger job succeeded because it only created the child; add strategy: depend to mirror the child status",
            "GitLab retries the child automatically"
          ],
          answer: 2,
          why: "Without strategy: depend the trigger job succeeds as soon as the downstream pipeline is created. strategy: depend makes it wait and take the child's status. There is no automatic retry or infinite wait."
        }
      ]
    },
    {
      id: "quality-gates-sonarqube",
      title: "Quality gates with SonarQube and security scanners",
      mins: 120,
      summary: "Add code quality and security gates to CI that catch real problems without blocking every merge. You will run SonarQube, configure quality profiles and a quality gate focused on new code, import coverage, fail the build on the gate, decorate pull requests, and combine Sonar with Trivy, Gitleaks and Semgrep at the right points in the pipeline.",
      sections: [
        {
          h: "What a quality gate is, and why it belongs in CI",
          p: [
            "A quality gate is a pass or fail decision made from measurements of the code: new bugs, new vulnerabilities, coverage of changed lines, duplication, unreviewed security hotspots. CI runs the analysis, the gate evaluates the result, and the pipeline fails if the gate fails. The point is to make standards automatic and visible instead of relying on reviewers to notice everything.",
            "Gates fail in two ways. Too weak, and they are ignored theatre. Too strict on old code, and every merge is blocked by thousands of issues nobody on the current team wrote, so people learn to bypass the gate. The modern answer is to gate on new code only: hold every change to a high bar and let legacy issues be fixed gradually as files are touched.",
            "Scope matters. SonarQube focuses on code quality and a good share of security issues in your own code. It does not replace secret scanning, dependency and container vulnerability scanning, or infrastructure-as-code checks, which the devsecops lesson covered. A good pipeline layers several focused tools and decides for each one whether it blocks, warns or only reports."
          ]
        },
        {
          h: "SonarQube editions and how analysis works",
          p: [
            "SonarQube comes in a few forms. SonarQube Community Build is the free, open-source self-managed version, released roughly monthly. It analyses one branch per project, normally main, and has no pull request analysis or decoration. SonarQube Server (Developer edition and up) is commercial and adds branch and PR analysis, PR decoration on GitHub, GitLab, Bitbucket and Azure DevOps, and more security rules. SonarQube Cloud is the hosted SaaS, free for public projects, with branch and PR analysis included.",
            "The architecture has three parts. The scanner runs in your CI job: it reads source, tests and reports, runs the language analysers and uploads a report. The server's compute engine processes the report in the background and stores results in a database (PostgreSQL in production; the embedded database is for evaluation only). The web UI and API show results and evaluate the quality gate. Because processing is asynchronous, a CI job must explicitly wait for the gate result if it wants to fail on it.",
            "Scanners exist for different build tools: the Maven and Gradle plugins for Java, the .NET scanner, and the generic sonar-scanner CLI for everything else, available as a Docker image. In CI, use a project-scoped analysis token stored as a masked secret and fetch full Git history (no shallow clone) so blame data and new-code detection work."
          ]
        },
        {
          h: "Quality profiles, quality gates and the new-code focus",
          p: [
            "A quality profile is the set of rules applied to a language. Start from the built-in Sonar way profile, then extend it (inherit and add rules) rather than copying it, so you get rule updates automatically. Turning off rules that do not fit your codebase is normal, but record why. Different profiles per team are possible; try to keep them few.",
            "A quality gate is the set of conditions that decide pass or fail. The built-in Sonar way gate checks new code only: no new issues, all new security hotspots reviewed, coverage on new code of at least 80 percent, and duplication on new code of no more than 3 percent. It is a good default. Custom gates are useful for legacy projects (for example a lower coverage threshold while tests are being added) but every relaxation should have an owner and a review date.",
            "New code is defined per project: changes since the previous version, changes in the last N days, changes compared to a reference branch, or since a specific analysis. For trunk-based teams, the previous version or a number of days works well; for PR analysis the reference is the target branch. Coverage on new code counts only lines that were added or changed, so a team can hold a high bar on every change even if total coverage is 30 percent."
          ],
          list: [
            "Issues have a severity and a software quality (security, reliability, maintainability). Gate on security and reliability first.",
            "Security hotspots are code that needs a human to judge, such as a weak hash used for a cache key. Review them as safe or fix them; they are not automatically bugs.",
            "Mark false positives as such in the UI, or exclude generated code and vendored files with sonar.exclusions, instead of weakening the gate."
          ]
        },
        {
          h: "Running the scanner in CI with coverage",
          p: [
            "SonarQube does not run your tests. Your test job produces a coverage report in a supported format (Cobertura XML from coverage.py, LCOV for JavaScript, JaCoCo XML for Java, OpenCover or Cobertura for .NET), passes it as an artifact, and the scanner imports it through a property. If coverage shows 0 percent, the usual cause is a path mismatch: file paths in the report do not match the paths the scanner sees.",
            "Put stable settings in sonar-project.properties in the repo and pass the server URL and token from CI secrets as SONAR_HOST_URL and SONAR_TOKEN. Set sonar.qualitygate.wait=true so the scanner polls the server until the compute engine finishes and exits non-zero if the gate fails. That single property is what turns a report into a gate. In Jenkins, the SonarQube plugin offers withSonarQubeEnv and waitForQualityGate, which uses a webhook from SonarQube back to Jenkins instead of polling.",
            "On GitHub Actions, use the official SonarSource scan action. On GitLab, use the scanner image directly as below. Cache the scanner's plugin cache between runs to save time."
          ],
          code: {
            lang: "yaml",
            src: [
              "# sonar-project.properties",
              "#   sonar.projectKey=acme_orders",
              "#   sonar.sources=src",
              "#   sonar.tests=tests",
              "#   sonar.python.coverage.reportPaths=coverage.xml",
              "#   sonar.exclusions=**/migrations/**,**/generated/**",
              "#   sonar.qualitygate.wait=true",
              "#   sonar.qualitygate.timeout=300",
              "",
              "unit-tests:",
              "  stage: test",
              "  image: python:3.12-slim",
              "  script:",
              "    - pip install -r requirements.txt pytest pytest-cov",
              "    - pytest --cov=src --cov-report=xml:coverage.xml",
              "  artifacts: { paths: [coverage.xml] }",
              "",
              "sonarqube-check:",
              "  stage: test",
              "  image: { name: sonarsource/sonar-scanner-cli:latest, entrypoint: [''] }",
              "  needs: [unit-tests]                  # brings coverage.xml",
              "  variables:",
              "    GIT_DEPTH: '0'                     # full history for blame and new code",
              "    SONAR_USER_HOME: ${CI_PROJECT_DIR}/.sonar",
              "  cache: { key: sonar, paths: [.sonar/cache] }",
              "  script: sonar-scanner              # SONAR_HOST_URL and SONAR_TOKEN are masked CI variables",
              "  rules:",
              "    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH",
              "    - if: $CI_PIPELINE_SOURCE == 'merge_request_event'   # needs Developer edition or SonarQube Cloud"
            ]
          }
        },
        {
          h: "PR decoration and making the gate count",
          p: [
            "With branch and PR analysis (paid editions or SonarQube Cloud), the scanner detects PR context from the CI environment and SonarQube posts the gate status and a summary of new issues on the pull request or merge request. Configure the DevOps platform integration once in SonarQube (a GitHub App, GitLab token, Bitbucket or Azure DevOps), bind each project to its repo, and decoration works automatically. Developers see the result where they already work.",
            "A gate only counts if it blocks merging. On GitHub, make the Sonar check, or the CI job that waits for it, a required status check in branch protection or rulesets. On GitLab, require a successful pipeline before merge. Without that step the gate is advisory, and advisory gates get ignored under deadline pressure.",
            "Have a clear exception path. Sometimes a release must go out with a known issue. Allow a named role to accept the risk in SonarQube (marking an issue as accepted with a comment) rather than disabling the gate or the job. Review accepted issues periodically. If the same rule is accepted everywhere, fix the rule or the profile instead."
          ]
        },
        {
          h: "Combining Sonar with Trivy, Gitleaks and Semgrep without drowning in noise",
          p: [
            "Each tool covers a different risk. Gitleaks finds committed secrets. Semgrep finds code patterns, including custom rules you write for your own frameworks in a few lines of YAML. Trivy finds vulnerable dependencies, container image CVEs and infrastructure misconfigurations. SonarQube tracks code quality, coverage and a broad set of bugs and vulnerabilities over time. Overlap between Semgrep and Sonar is fine if only one of them blocks on a given class of issue.",
            "Place gates by speed and certainty. Pre-commit hooks run Gitleaks and formatters in seconds on the developer's machine. The PR pipeline runs diff-aware checks that block: secrets in new commits, high-confidence Semgrep rules on changed files, Sonar's new-code gate, and critical fixable vulnerabilities in new dependencies. Main and release pipelines run full scans and image scans and publish results. Scheduled nightly scans catch new CVEs in code that has not changed.",
            "Noise control is what keeps gates alive. Use baselines so existing findings do not block (Gitleaks baseline file, Semgrep baseline commit, Sonar new code). Block only on high severity with an available fix, and report the rest. Keep suppression files in the repo with a reason and an expiry date. Route findings to the owning team. Measure the false positive rate and fix or remove rules that are wrong more often than they are right."
          ],
          code: {
            lang: "bash",
            src: [
              "# PR pipeline: fast, diff-aware, blocking",
              "gitleaks git --log-opts=\"origin/main..HEAD\" --redact --exit-code 1 .",
              "semgrep scan --config p/default --baseline-commit origin/main --error",
              "trivy fs --scanners vuln,misconfig --severity HIGH,CRITICAL --ignore-unfixed \\",
              "  --exit-code 1 .",
              "sonar-scanner                     # sonar.qualitygate.wait=true: fails on the new-code gate",
              "",
              "# Main or release pipeline: full scans, publish results",
              "gitleaks git --baseline-path .gitleaks-baseline.json --report-path gitleaks.json .",
              "trivy image --severity CRITICAL --ignore-unfixed --exit-code 1 \\",
              "  registry.example.com/orders:$CI_COMMIT_SHORT_SHA",
              "trivy image --format cyclonedx --output sbom.json registry.example.com/orders:$CI_COMMIT_SHORT_SHA",
              "",
              "# Known, accepted findings live in the repo with a reason",
              "#   .trivyignore:   CVE-XXXX-YYYY  # no fix upstream, not reachable, review by 2027-03-01",
              "#   .gitleaksignore: fingerprints of test fixtures"
            ]
          }
        }
      ],
      cheats: [
        ["Quality profile", "Rule set applied to a language; extend Sonar way instead of copying it"],
        ["Quality gate", "Pass or fail conditions on analysis results; Sonar way checks new code only"],
        ["New code definition", "Previous version, number of days, reference branch or specific analysis"],
        ["sonar.qualitygate.wait=true", "Scanner waits for the server and exits non-zero if the gate fails"],
        ["sonar.python.coverage.reportPaths", "Path to Cobertura XML coverage for Python (LCOV and JaCoCo have their own properties)"],
        ["SONAR_TOKEN / SONAR_HOST_URL", "Environment variables the scanner reads for auth and server URL"],
        ["GIT_DEPTH: 0 / fetch-depth: 0", "Full clone so blame and new-code detection work"],
        ["waitForQualityGate", "Jenkins step that pauses until SonarQube's webhook reports the gate result"],
        ["Security hotspot", "Code that needs human review; mark safe or fix"],
        ["gitleaks git --baseline-path", "Report only secrets not already in the baseline file"],
        ["semgrep scan --baseline-commit REF --error", "Report only findings introduced since REF and fail on them"],
        ["trivy fs --ignore-unfixed --exit-code 1", "Fail only on vulnerabilities that have a fix available"]
      ],
      lab: {
        goal: "Run SonarQube Community Build in Docker, scan a small Python project with coverage using the scanner container, see the quality gate fail on new code, then fix it and see it pass. Free and local; Docker needs about 4 GB of memory available.",
        steps: [
          "Start the server: docker network create sonar, then docker run -d --name sonarqube --network sonar -p 9000:9000 -e SONAR_ES_BOOTSTRAP_CHECKS_DISABLE=true sonarqube:community. Wait until http://localhost:9000 shows the login page, log in as admin with password admin and set a new password.",
          "Create a project manually with key demo, choose 'Locally' as the analysis method, and generate a project analysis token. Export it in your shell: export SONAR_TOKEN=the_token.",
          "Create a folder with src/calc.py (two functions, add and divide, where divide does not handle zero), tests/test_calc.py testing only add, and sonar-project.properties with sonar.projectKey=demo, sonar.sources=src, sonar.tests=tests, sonar.python.coverage.reportPaths=coverage.xml and sonar.qualitygate.wait=true.",
          "Produce coverage: python3 -m venv .venv, .venv/bin/pip install pytest pytest-cov, then .venv/bin/pytest --cov=src --cov-report=xml:coverage.xml. Run git init and commit the files so the scanner has SCM data.",
          "Scan from a container on the same network: docker run --rm --network sonar -e SONAR_HOST_URL=http://sonarqube:9000 -e SONAR_TOKEN -v \"$PWD:/usr/src\" sonarsource/sonar-scanner-cli. Note the exit code with echo $?. Open the project and look at coverage, issues and the gate.",
          "The first analysis sets the baseline, so new-code conditions may not apply yet. In Quality Gates, copy Sonar way into a gate named Strict, add an overall code condition requiring coverage of at least 90 percent, and assign it to the demo project. Re-run the scanner and confirm a non-zero exit code.",
          "Add a test for divide (including a zero case with pytest.raises), regenerate coverage, commit and scan again. Confirm the gate passes and the scanner exits 0.",
          "Optional: add a Gitleaks run (docker run --rm -v \"$PWD:/repo\" zricethezav/gitleaks:latest git /repo) after committing a fake AWS-style key in a file, see it fail, then remove the commit."
        ],
        check: "The SonarQube project shows imported coverage that is not zero, the scanner exits non-zero while the Strict gate fails and exits 0 after you add tests, and the gate status on the project page changes from Failed to Passed."
      },
      interview: [
        {
          q: "How do you introduce a quality gate on a large legacy codebase without blocking every merge?",
          a: "Gate on new code only. The default Sonar way gate checks issues, hotspots, coverage and duplication on lines changed since the new-code baseline, so the bar is high for every change while legacy debt does not block anyone. I would set the new-code definition to match how the team releases, start with the gate reporting for a couple of weeks to tune false positives and exclusions, then make it a required check. Legacy debt gets paid down opportunistically as files are touched, plus targeted work on the riskiest areas."
        },
        {
          q: "SonarQube shows 0 percent coverage even though tests run in CI. How do you debug it?",
          a: "SonarQube only imports a report; it never runs tests. I check that the test job actually produces the report in a supported format, that it is passed to the scanner job as an artifact, and that the property names the right path, such as sonar.python.coverage.reportPaths. The most common cause is a path mismatch: paths inside the report do not match the source paths the scanner sees, for example because tests ran in a different directory or container. The scanner debug log (-X) shows whether the report was found and how many files matched."
        },
        {
          q: "How do you make the build fail when the SonarQube gate fails?",
          a: "Analysis is asynchronous: the scanner uploads a report and the server processes it later. So the CI job has to wait. With the scanner CLI or the build-tool scanners I set sonar.qualitygate.wait=true, which polls until processing finishes and exits non-zero on failure. In Jenkins I use withSonarQubeEnv for the scan and then waitForQualityGate, which listens for SonarQube's webhook. Then I make that job a required check in branch protection, otherwise a red job can still be merged."
        },
        {
          q: "Where would you place Gitleaks, Semgrep, Trivy and SonarQube in a pipeline?",
          a: "By speed and confidence. Gitleaks runs first, in a pre-commit hook and again on PRs against the new commits, because leaked secrets need immediate action. On PRs, Semgrep runs diff-aware with a small set of high-confidence blocking rules, SonarQube enforces the new-code gate, and Trivy checks dependencies for high or critical issues with fixes. On main and releases, Trivy scans the built image and produces an SBOM, and full scans publish results. A nightly scheduled scan catches newly published CVEs in unchanged code."
        },
        {
          q: "Developers complain the security gates are noisy. What do you do?",
          a: "Measure before arguing: which rules fire most, and how many findings are dismissed as false positives. Then use baselines so existing findings stop blocking, block only on high-severity, fixable, high-confidence issues and report the rest, and tune or remove rules with poor precision. Keep suppressions in the repo with a reason and expiry so they are reviewed. Make results show up in the PR with a clear fix suggestion. The goal is that a red gate is almost always a real problem, which is what keeps people from routing around it."
        }
      ],
      quiz: [
        {
          q: "What does the built-in Sonar way quality gate focus on?",
          options: [
            "Total issues across the whole codebase",
            "Only security hotspots",
            "Conditions on new code such as no new issues and coverage on new code",
            "Build time and test count"
          ],
          answer: 2,
          why: "Sonar way applies its conditions to new code, so legacy debt does not block every change. It is not based on overall totals or build metrics, and hotspots are only one of its conditions."
        },
        {
          q: "A team on SonarQube Community Build wants quality gate results posted on every pull request. What is true?",
          options: [
            "They need a paid SonarQube Server edition or SonarQube Cloud, because Community Build analyses one branch and has no PR decoration",
            "They only need to set sonar.pullrequest.key",
            "Community Build decorates PRs on GitHub but not on GitLab",
            "PR decoration requires Jenkins"
          ],
          answer: 0,
          why: "Branch and PR analysis and PR decoration are in Developer edition and above, and in SonarQube Cloud. Setting PR properties on Community Build does not enable them, and the CI tool is irrelevant."
        },
        {
          q: "Which setting makes the scanner fail the CI job when the gate fails?",
          options: [
            "sonar.verbose=true",
            "sonar.exclusions",
            "GIT_DEPTH=0",
            "sonar.qualitygate.wait=true"
          ],
          answer: 3,
          why: "With qualitygate.wait the scanner polls the server and exits non-zero on a failed gate. Verbose only adds logging, exclusions change what is analysed, and full history helps blame and new-code detection."
        },
        {
          q: "Which approach keeps a new Semgrep gate from blocking teams on hundreds of existing findings?",
          options: [
            "Run Semgrep only on release tags",
            "Run it diff-aware with a baseline commit so only findings introduced by the change fail the job",
            "Set the job to allow_failure everywhere",
            "Disable all rules above medium severity"
          ],
          answer: 1,
          why: "A baseline reports only new findings, so the gate stays strict for changes without blocking on legacy. Release-only scans find issues too late, allow_failure makes the gate meaningless, and dropping high-severity rules removes the most important checks."
        }
      ]
    },
    {
      id: "ansible-at-scale",
      title: "Ansible at scale",
      mins: 160,
      summary: "Take Ansible from a few playbooks to a managed automation platform. You will design reusable roles and pin collections, build inventory from AWS automatically, package dependencies in execution environments, run jobs through AWX or Ansible Automation Platform, test roles with Molecule and ansible-lint, tune performance, roll out changes safely in batches, and hand off cleanly between Terraform and Ansible.",
      sections: [
        {
          h: "Role design and pinned collections",
          p: [
            "The ansible lesson covered roles and collections. At scale the rules tighten. A role should do one job (install and configure nginx, harden SSH), expose a small set of documented variables in defaults/main.yml prefixed with the role name, and be safe to run repeatedly. Validate inputs with meta/argument_specs.yml: Ansible checks types, required options and choices before the role runs, which turns a confusing failure halfway through into a clear error at the start.",
            "Package shared roles, modules and plugins as collections in your own namespace (acme.platform) and publish them to a private Automation Hub, Galaxy NG or a Git repo. Every playbook repo then lists its dependencies in a requirements.yml with version constraints, installed by ansible-galaxy in CI and baked into the execution environment. Unpinned dependencies mean a run next Tuesday may behave differently from today with no code change.",
            "Use fully qualified collection names (ansible.builtin.copy, not copy) everywhere. They make it obvious where a module comes from, avoid name clashes, and are required by ansible-lint's stricter profiles. Keep site-specific data in inventory and group_vars, not in roles, so the same role works for every team."
          ],
          code: {
            lang: "yaml",
            src: [
              "# requirements.yml - installed with: ansible-galaxy install -r requirements.yml",
              "collections:",
              "  - name: amazon.aws",
              "    version: \">=9.0.0,<10.0.0\"         # pin the major you tested",
              "  - name: community.general",
              "    version: \">=10.0.0,<11.0.0\"",
              "  - name: https://github.com/acme/ansible-collection-platform.git",
              "    type: git",
              "    version: v2.3.1                      # tag of your internal collection",
              "roles:",
              "  - name: acme.base_hardening",
              "    src: git+https://github.com/acme/ansible-role-base-hardening.git",
              "    version: v1.8.0",
              "",
              "# roles/motd/meta/argument_specs.yml - fail fast on bad input",
              "argument_specs:",
              "  main:",
              "    options:",
              "      motd_owner: { type: str, required: true }",
              "      motd_level: { type: str, choices: [info, warning], default: info }"
            ]
          }
        },
        {
          h: "Dynamic inventory from AWS",
          p: [
            "A static hosts file is wrong as soon as an Auto Scaling group replaces an instance. Inventory plugins query the source of truth at run time. The amazon.aws.aws_ec2 plugin lists instances with your filters, sets connection variables, and builds groups from tags, regions and other attributes with keyed_groups. The file name must end in aws_ec2.yml or aws_ec2.yaml so Ansible picks the right plugin.",
            "Tag instances when you create them (Role, Env, Team) and let groups follow: role_web, env_prod. Playbooks target groups, never IP addresses. Use compose to set ansible_host to the private IP, and run from inside the VPC. For instances without SSH access, the amazon.aws SSM connection plugin runs tasks through Systems Manager instead. The same pattern exists for Azure, GCP, VMware, NetBox and others.",
            "Large inventories are slow to build on every run. Enable inventory caching with a short timeout, query only the regions you need, and use filters so the API returns fewer instances. Check what Ansible sees with ansible-inventory --graph before you run anything against production."
          ],
          code: {
            lang: "yaml",
            src: [
              "# inventory/prod.aws_ec2.yml",
              "plugin: amazon.aws.aws_ec2",
              "regions: [eu-west-1, us-east-1]",
              "filters:",
              "  instance-state-name: running",
              "  tag:Env: prod",
              "  tag:ManagedBy: ansible",
              "hostnames: [tag:Name, private-dns-name]",
              "compose:",
              "  ansible_host: private_ip_address",
              "keyed_groups:",
              "  - { key: tags.Role, prefix: role }        # role_web, role_db",
              "  - { key: tags.Env, prefix: env }          # env_prod",
              "  - { key: placement.region, prefix: region }",
              "cache: true",
              "cache_plugin: ansible.builtin.jsonfile",
              "cache_connection: ~/.cache/ansible-inventory",
              "cache_timeout: 300",
              "",
              "# Check before running:",
              "#   ansible-inventory -i inventory/prod.aws_ec2.yml --graph",
              "#   ansible-playbook -i inventory/ site.yml --limit role_web --check --diff"
            ]
          }
        },
        {
          h: "Execution environments and ansible-navigator",
          p: [
            "Works on my laptop is a big problem with Ansible: each control node has a different ansible-core, different collections and different Python libraries such as boto3. An execution environment (EE) is a container image that holds ansible-core, ansible-runner, the collections and the Python and system dependencies. Everyone, including CI and AWX, runs playbooks inside the same image, so behaviour is identical everywhere.",
            "ansible-builder builds an EE from a definition file that points at a base image and lists Galaxy, Python and system requirements. Tag images with a version, scan them like any other image, and rebuild on a schedule for security fixes. ansible-navigator runs playbooks inside an EE: ansible-navigator run site.yml with --eei for the image and --mode stdout for normal output, or the interactive mode to browse plays, tasks and results. Put defaults in an ansible-navigator.yml file in the repo.",
            "Keep one or two well-maintained EEs per platform (for example cloud and network) rather than one per team. Version them with the requirements file so a collection upgrade is a reviewed change, and test playbooks against a new EE before switching production to it."
          ],
          code: {
            lang: "yaml",
            src: [
              "# execution-environment.yml (ansible-builder format version 3)",
              "version: 3",
              "images:",
              "  base_image:",
              "    name: ghcr.io/ansible-community/community-ee-minimal:latest",
              "dependencies:",
              "  galaxy: requirements.yml      # collections and roles, pinned",
              "  python: requirements.txt      # e.g. boto3 and botocore for amazon.aws",
              "  system: bindep.txt            # OS packages, e.g. openssh-clients",
              "",
              "# Build and run:",
              "#   ansible-builder build -f execution-environment.yml -t registry.example.com/ee/cloud:2026.12",
              "#   ansible-navigator run site.yml -i inventory/ \\",
              "#     --eei registry.example.com/ee/cloud:2026.12 --mode stdout",
              "#   ansible-navigator collections --eei registry.example.com/ee/cloud:2026.12",
              "#     (browse what is inside the image)"
            ]
          }
        },
        {
          h: "AWX and Ansible Automation Platform",
          p: [
            "Running playbooks from laptops does not scale past a few engineers. You lose audit trails, credentials end up on many machines, and nobody knows which version ran where. A controller adds a central place to run automation: projects (Git repos), inventories (including dynamic sources), credentials stored encrypted and injected at run time, job templates (playbook plus inventory plus credentials plus EE), RBAC, schedules, surveys that ask users a few safe questions, and workflows that chain job templates with success and failure branches.",
            "Red Hat Ansible Automation Platform (AAP) is the supported product. It bundles automation controller, private automation hub for collections and EEs, Event-Driven Ansible for reacting to events such as alerts, and a unified gateway for authentication. AWX is the upstream open-source project for the controller. Note that AWX has had no new release since mid-2024 while its maintainers refactor it, so for a new production deployment either budget for AAP or choose a lighter runner such as a CI pipeline using EEs.",
            "Whatever the controller, the patterns are the same. Self-service: a job template with a survey lets the service desk restart a service or rotate a certificate without shell access. Separation: playbook authors change Git, the controller runs it, and credentials stay in the controller. Integration: CI or a ticketing system triggers job templates through the API, and results feed back into chat and the ticket."
          ],
          list: [
            "Job template: playbook, inventory, credentials, execution environment and options, runnable by allowed users or the API.",
            "Workflow template: a graph of job templates, approvals and inventory syncs with success and failure paths.",
            "Credential types: machine (SSH), cloud (AWS, Azure), vault password, source control, and custom types for anything else.",
            "Event-Driven Ansible: rulebooks that watch sources such as webhooks, Kafka or alerts and trigger job templates."
          ]
        },
        {
          h: "Testing roles with ansible-lint and Molecule",
          p: [
            "Untested roles break in production in boring ways: a typo in a variable name, a task that is not idempotent, a package name that differs on another distribution. Two tools catch most of it. ansible-lint checks playbooks and roles against rules for syntax, deprecated features, missing FQCNs, risky shell use and naming. Use its profiles (min, basic, moderate, safety, shared, production) to tighten over time, and run it in pre-commit and CI.",
            "Molecule tests a role end to end. A scenario creates throwaway instances (Docker or Podman containers, or VMs), applies the role (converge), applies it again and fails if anything reports changed (idempotence), then runs verification tasks that assert the result. molecule test runs the whole sequence and destroys the instances; molecule converge and molecule verify let you iterate while developing. The Docker driver lives in the molecule-plugins package.",
            "Containers are fast but are not full machines: no systemd by default, minimal packages and no real kernel modules. Use images prepared for Ansible testing when you need systemd, or a VM driver for roles that touch the kernel, networking or boot. Run Molecule in CI on every change to a role, across each distribution you support."
          ],
          code: {
            lang: "yaml",
            src: [
              "# roles/motd/molecule/default/molecule.yml",
              "driver:",
              "  name: docker                       # pip install molecule 'molecule-plugins[docker]'",
              "platforms:",
              "  - name: node-a",
              "    image: python:3.12-slim-bookworm  # has Python, so Ansible works without a prepare step",
              "    command: sleep infinity",
              "    pre_build_image: true",
              "  - name: node-b",
              "    image: python:3.12-slim-bookworm",
              "    command: sleep infinity",
              "    pre_build_image: true",
              "provisioner:",
              "  name: ansible",
              "  inventory:",
              "    group_vars:",
              "      all: { motd_owner: platform-team }",
              "verifier:",
              "  name: ansible",
              "",
              "# molecule test  -> create, converge, idempotence, verify, destroy",
              "# molecule converge && molecule login -h node-a   (debug interactively)"
            ]
          }
        },
        {
          h: "Performance: forks, pipelining, strategies and fact caching",
          p: [
            "By default Ansible talks to 5 hosts at a time (forks) and, for every task, opens SSH, copies a Python module over, runs it and cleans up. Raising forks to 30 to 100 is the first win, limited by the control node's CPU and memory. SSH pipelining runs modules without the temporary file copy and can cut run time a lot; it requires that sudo is not configured with requiretty. ControlPersist keeps SSH connections open between tasks.",
            "Facts are expensive on large fleets. Use gathering = smart with a fact cache (jsonfile or Redis) so facts are reused between runs, gather only the subsets you need, or turn off gather_facts for plays that do not use them. The linear strategy (default) runs each task on all hosts before the next task, which keeps runs readable. The free strategy lets each host race ahead, which is faster when hosts differ in speed but makes output harder to read. Use async and poll for long tasks such as package upgrades.",
            "Mitogen for Ansible replaces the module transport and can make runs several times faster, but it is a third-party project that often lags behind new ansible-core releases and is not supported by Red Hat or inside AAP. Try the built-in options first, and profile with the profile_tasks callback to find the real slow tasks before tuning blindly."
          ],
          code: {
            lang: "ini",
            src: [
              "# ansible.cfg",
              "[defaults]",
              "forks = 50",
              "gathering = smart",
              "fact_caching = jsonfile",
              "fact_caching_connection = ~/.cache/ansible-facts",
              "fact_caching_timeout = 7200",
              "callbacks_enabled = ansible.posix.profile_tasks   ; per-task timing at the end",
              "interpreter_python = auto_silent",
              "",
              "[ssh_connection]",
              "pipelining = True                ; needs sudoers without requiretty",
              "ssh_args = -o ControlMaster=auto -o ControlPersist=60s"
            ]
          }
        },
        {
          h: "Rolling updates, and the Terraform handoff",
          p: [
            "Never change every production host at once. serial runs the whole play on a batch of hosts before moving to the next batch, and it accepts a list so you can start with one canary host and then grow (1, then 25 percent, then 50 percent). max_fail_percentage stops the rollout when too many hosts in a batch fail, and any_errors_fatal stops everything on the first failure for changes where partial rollout is worse than none. Pair batches with load balancer drain and health checks using delegate_to, and use throttle or run_once for tasks that must not run in parallel, such as database migrations.",
            "Terraform and Ansible meet at the handoff between provisioning and configuration. The clean pattern: Terraform creates the infrastructure and tags it; Ansible discovers hosts through dynamic inventory by those tags; nothing passes IP addresses by hand. Avoid running Ansible from Terraform local-exec provisioners, which hide failures and do not re-run when configuration changes. Alternatives: bake images with Packer using Ansible as the provisioner and keep runtime configuration minimal, use cloud-init for first boot, or read Terraform state as inventory with the cloud.terraform collection. In AAP, workflows can run a Terraform step and then the configuration job."
          ],
          code: {
            lang: "yaml",
            src: [
              "- name: Rolling update of the web tier",
              "  hosts: role_web:&env_prod",
              "  serial: [1, \"25%\", \"50%\"]          # canary, then bigger batches",
              "  max_fail_percentage: 10",
              "  become: true",
              "  pre_tasks:",
              "    - name: Drain this host from the load balancer",
              "      ansible.builtin.uri:",
              "        url: \"https://lb-api.internal/pools/web/members/{{ inventory_hostname }}/disable\"",
              "        method: POST",
              "      delegate_to: localhost",
              "  roles:",
              "    - acme.platform.webapp",
              "  post_tasks:",
              "    - name: Wait until the app is healthy",
              "      ansible.builtin.uri:",
              "        url: \"http://{{ ansible_host }}:8080/healthz\"",
              "      register: health",
              "      until: health.status == 200",
              "      retries: 20",
              "      delay: 3",
              "    - name: Put the host back in the pool",
              "      ansible.builtin.uri:",
              "        url: \"https://lb-api.internal/pools/web/members/{{ inventory_hostname }}/enable\"",
              "        method: POST",
              "      delegate_to: localhost"
            ]
          }
        }
      ],
      cheats: [
        ["ansible-galaxy install -r requirements.yml", "Install pinned collections and roles listed in one file"],
        ["meta/argument_specs.yml", "Declare and validate role inputs before the role runs"],
        ["plugin: amazon.aws.aws_ec2", "Dynamic EC2 inventory; file name must end in aws_ec2.yml"],
        ["keyed_groups", "Build inventory groups from tags or attributes, e.g. role_web"],
        ["ansible-inventory -i INV --graph", "Show the groups and hosts Ansible will see"],
        ["ansible-builder build -t IMAGE", "Build an execution environment image from execution-environment.yml"],
        ["ansible-navigator run site.yml --eei IMAGE --mode stdout", "Run a playbook inside an execution environment"],
        ["molecule test", "Create, converge, check idempotence, verify and destroy a role test scenario"],
        ["ansible-lint --profile production", "Lint with the strictest rule profile"],
        ["forks / pipelining", "Hosts handled in parallel / run modules without temp file copies"],
        ["serial: [1, \"25%\", \"50%\"]", "Roll out in growing batches starting with one canary host"],
        ["max_fail_percentage / any_errors_fatal", "Stop the rollout when too many hosts fail / on the first failure"]
      ],
      lab: {
        goal: "Write a small role, lint it, and test it with Molecule against two Docker containers, including an idempotence check and verify assertions. Then run it in batches with serial. Needs Python 3.10 or newer and Docker.",
        steps: [
          "Set up tools: python3 -m venv .venv and source .venv/bin/activate, then pip install ansible-core ansible-lint molecule \"molecule-plugins[docker]\" docker, then ansible-galaxy collection install community.docker.",
          "Create the role: mkdir roles and ansible-galaxy role init roles/motd. In defaults/main.yml set motd_owner: unknown and motd_level: info. In tasks/main.yml add an ansible.builtin.template task writing /etc/motd from templates/motd.j2 (owned by root, mode 0644) and an ansible.builtin.file task creating /opt/motd with mode 0755. Add meta/argument_specs.yml with motd_owner as a required string and motd_level with choices info and warning.",
          "Create roles/motd/molecule/default/ with molecule.yml as shown in this lesson, converge.yml containing a play on hosts all with become: false (containers run as root) that includes the role by name motd, and verify.yml that uses ansible.builtin.slurp on /etc/motd and ansible.builtin.assert that the decoded content contains platform-team.",
          "Because Molecule looks up the role by name, run from the role folder with ANSIBLE_ROLES_PATH pointing at the parent: cd roles/motd and export ANSIBLE_ROLES_PATH=$PWD/.. then run molecule converge. Run docker ps and see node-a and node-b.",
          "Run molecule verify, then break idempotence on purpose by adding an ansible.builtin.shell task that runs date >> /tmp/log, and run molecule idempotence. See it fail, then remove the task (or add changed_when: false if the command is truly read-only).",
          "Run ansible-lint from the role folder and fix any findings, such as missing FQCNs or unnamed tasks. Then run the full molecule test and confirm the containers are destroyed at the end.",
          "Try batching: add serial: 1 to the play in converge.yml, change motd_level to warning in the group_vars of molecule.yml, and run molecule converge. Watch the output process node-a completely, then node-b."
        ],
        check: "molecule test finishes with converge, idempotence and verify all passing and leaves no containers running; idempotence fails when you add the shell task; ansible-lint reports no violations; and the serial run shows PLAY output for one host at a time."
      },
      interview: [
        {
          q: "How do you make Ansible runs reproducible across engineers, CI and AWX?",
          a: "Pin everything and run it in the same container. Collections and roles go in requirements.yml with version constraints, Python libraries in requirements.txt, and all of them are built into an execution environment image with ansible-builder. Engineers use ansible-navigator with that image, CI uses the same image, and AWX or AAP job templates reference it by tag. Upgrading a collection then becomes a reviewed change that produces a new EE version, tested with Molecule and a check-mode run before production uses it."
        },
        {
          q: "How would you roll out a configuration change to 2,000 servers safely?",
          a: "Target hosts through dynamic inventory groups, not lists. Run first in check and diff mode against a sample. Then use serial with a growing list, starting with one canary host and then percentages, plus max_fail_percentage so the run stops if a batch goes bad. For services behind a load balancer I drain each host with a delegated task, apply the change, wait for a health check, and re-enable it. Forks are tuned so batches finish quickly, and the run goes through AWX or AAP so it is logged and repeatable."
        },
        {
          q: "Your playbook takes 40 minutes on 500 hosts. How do you speed it up?",
          a: "First measure with the profile_tasks callback to find the slow tasks rather than guessing. Common wins are raising forks, enabling SSH pipelining and ControlPersist, caching facts or gathering only the needed subsets, and replacing loops that call a package module once per item with one call that takes a list. Long tasks can use async. The free strategy helps when hosts vary in speed. Mitogen can be much faster but it lags ansible-core releases and is unsupported in AAP, so I treat it as a last resort."
        },
        {
          q: "What does Molecule give you that ansible-lint does not?",
          a: "ansible-lint is static analysis: it reads YAML and flags syntax problems, deprecated usage, missing FQCNs and risky patterns without running anything. Molecule actually runs the role against real instances, usually containers, then applies it a second time to prove idempotence and runs verification tasks that assert the end state. Lint catches style and some bugs in seconds; Molecule catches behaviour bugs, distribution differences and non-idempotent tasks. I run both in CI for every role change."
        },
        {
          q: "Where do Terraform and Ansible hand off in your setup?",
          a: "Terraform owns infrastructure lifecycle: networks, instances, load balancers, IAM, and it tags everything with role and environment. Ansible owns configuration inside the machines and finds them through dynamic inventory by those tags, so no IP addresses are passed between tools. I avoid local-exec provisioners that run Ansible from Terraform because failures are hidden and changes to configuration do not re-run. For immutable setups I bake images with Packer and Ansible so Terraform just launches them, and if a controller is used, an AAP or CI workflow sequences the Terraform apply and the Ansible job."
        }
      ],
      quiz: [
        {
          q: "You need hosts grouped by their EC2 Role tag automatically. Which aws_ec2 inventory option does that?",
          options: [
            "hostnames",
            "compose",
            "filters",
            "keyed_groups"
          ],
          answer: 3,
          why: "keyed_groups creates groups from tag or attribute values, e.g. role_web. hostnames picks the inventory name, compose sets host variables, and filters limit which instances are returned."
        },
        {
          q: "What is the main purpose of an execution environment?",
          options: [
            "To package ansible-core, collections and Python dependencies into one container image so runs behave the same everywhere",
            "To run playbooks faster than SSH",
            "To replace inventory files",
            "To encrypt variables like ansible-vault"
          ],
          answer: 0,
          why: "An EE is a container image with Ansible and all its dependencies, used by navigator, CI and AWX alike. It does not change transport speed, inventory or encryption."
        },
        {
          q: "In a play with serial: [1, \"25%\"] and max_fail_percentage: 10, what happens when the first single-host batch fails?",
          options: [
            "Ansible skips that host and continues with all remaining hosts at once",
            "The failure rate of that batch is 100 percent, above 10, so the play stops before the next batch",
            "Ansible retries the host until it succeeds",
            "Nothing, because max_fail_percentage only applies to the last batch"
          ],
          answer: 1,
          why: "max_fail_percentage is evaluated per batch, and one failed host out of one is 100 percent, so the rollout stops. That is exactly the canary behaviour you want. Ansible does not retry automatically or jump to all hosts."
        },
        {
          q: "Which molecule step proves that applying the role twice makes no further changes?",
          options: [
            "converge",
            "verify",
            "idempotence",
            "syntax"
          ],
          answer: 2,
          why: "The idempotence step runs the role a second time and fails if any task reports changed. converge applies it the first time, verify asserts the end state, and syntax only checks the playbook parses."
        }
      ]
    }
  ]
});
