window.DEVOPS_PROBLEMS = (window.DEVOPS_PROBLEMS || []).concat([
  {
    "id": "pb-m12-artifact-strategy-150-teams",
    "type": "design",
    "diff": "H",
    "title": "Design an artifact management strategy for 150 teams",
    "tags": [
      "nexus",
      "artifactory",
      "maven",
      "npm",
      "pypi",
      "docker",
      "supply-chain"
    ],
    "prompt": "A retailer has 150 engineering teams building Java (Maven), Node.js (npm), Python (PyPI) and containerised services. Today each team does its own thing: some pull straight from Maven Central, npmjs and Docker Hub, some use a forgotten Nexus 2 server, and CI regularly fails on Docker Hub rate limits. Last quarter a dependency-confusion attempt using an internal npm package name was caught by luck. Builds run on GitHub Actions self-hosted runners in two data centres and on AWS, production runs on Kubernetes in AWS and on VMs on-premises, and audit requires proof of exactly what was deployed for 7 years. Design the artifact strategy and platform.",
    "hints": [
      "Start with the repository layout per format: which hosted, proxy and group repositories, and who may write where.",
      "Think about where builds run (two data centres and AWS) and what happens when one site or an upstream registry is unreachable.",
      "Cover the supply chain: dependency confusion, malicious packages, provenance, and how production proves where an image came from.",
      "Retention for 7 years is for what was deployed, not for every build. How do you tell the two apart?"
    ],
    "solution": [
      {
        "h": "Clarify and scope",
        "p": [
          "Ask: roughly how many builds a day and how much storage today (Docker images dominate growth)? Is there a budget for a commercial product, or must it be free or cloud-native? Who owns the platform, and what is the availability target, given that if the repository is down nobody can build? Which upstreams are allowed, and is there a security team that wants to block packages by policy? What does 7-year audit actually require: the binary, its SBOM, or only a record?",
          "Assume about 5,000 builds a day, tens of terabytes in a year mostly from images, a platform team of four to six, a target of 99.9 percent availability for reads, and an appetite for a commercial product if it pays for itself."
        ]
      },
      {
        "h": "Product choice",
        "p": [
          "At this scale and spread, run one self-hosted, multi-format repository manager with a high-availability option and replication: Nexus Repository Pro or Artifactory. Both support every format here; Artifactory is stronger at multi-site replication and build metadata, Nexus Pro is often cheaper for Java-heavy estates. Nexus Community Edition is ruled out: it has published usage limits on components and daily requests that 150 teams would exceed, after which it stops accepting new components, and it has no HA. Cloud registries (ECR, CodeArtifact) are used where they are the natural fit, for example ECR as the pull-through cache next to EKS, but not as the system of record, because on-premises VMs and runners must work the same way.",
          "Back the repository with a database (PostgreSQL) and object storage (S3 or an on-premises S3-compatible store) so nodes are stateless and storage scales separately."
        ]
      },
      {
        "h": "Repository layout and access",
        "p": [
          "Per format, the same three-layer pattern. Consumers read only through a group; publishers write only to hosted repositories; proxies cache approved upstreams."
        ],
        "list": [
          "Maven: maven-releases (hosted, redeploy disabled), maven-snapshots (hosted, 30-day cleanup), maven-central proxy, maven-public group. A shared parent pom holds distributionManagement; a standard CI settings.xml mirrors * to maven-public.",
          "npm: npm-internal for the @retailer scope, npm-npmjs proxy, npm-all group with internal first. A routing rule blocks @retailer/* from the proxy, which closes the dependency-confusion hole.",
          "PyPI: pypi-internal, pypi-org proxy, pypi-all group; internal package names reserved with a prefix and blocked upstream.",
          "Docker: docker-dockerhub proxy (ends rate-limit failures), docker-dev, docker-staging and docker-prod hosted repositories for promotion, and a docker-all group for pulls.",
          "Access: one service account per team per CI system, write only to that team's paths, read on groups, no delete; humans via SSO with read access; admin limited to the platform team. Tokens, not passwords, and OIDC to cloud registries where supported."
        ]
      },
      {
        "h": "Multi-site availability and performance",
        "p": [
          "Run an HA cluster in the primary data centre and a replica or edge node in the second data centre and in AWS, close to the runners and clusters. Proxies at each site cache what local builds pull, and hosted content replicates from the primary so a promotion in one place is visible everywhere. If the primary is down, reads still work from the local site; writes (publishing) pause until it recovers, which is acceptable if the read target is met. Back up the database and blob store daily and test a restore quarterly.",
          "Put a pull-through cache or registry mirror in front of every Kubernetes cluster and configure containerd mirrors so nodes pull base images and app images locally. Size the proxies' storage with cleanup on least-recently-used content, since upstream content can always be fetched again."
        ]
      },
      {
        "h": "Supply-chain controls and provenance",
        "p": [
          "Make the repository the policy point. Block known-malicious and critically vulnerable components at the proxy (Sonatype Firewall or JFrog Curation if licensed, otherwise a scanner plus a block list), quarantine newly published upstream versions for a short cooling-off period for npm and PyPI, and alert on any internal-name request that reaches a proxy.",
          "Every build publishes, next to the artifact, an SBOM (CycloneDX), the Git commit and build URL as metadata, and for images a cosign signature and SLSA provenance attestation. Kubernetes admission policy (Kyverno or a similar tool) only admits images from docker-prod that are signed by the CI identity. VMs deploy only from maven-releases by exact version."
        ]
      },
      {
        "h": "Promotion, retention and the 7-year audit",
        "p": [
          "Builds publish to dev repositories. A promotion job copies the same artifact or image digest to staging and then prod after each gate, and records the gate in metadata. Only the prod repositories are written by the promotion service account, so nothing reaches them any other way.",
          "Retention follows that split: snapshots and dev images are deleted after 30 days or keep-last-10; staging after 90 days unless promoted; anything that reached a prod repository is retained for 7 years together with its SBOM and attestation, and the deploy pipeline writes a deployment record (version, digest, environment, time, approver) to a separate audit store. Move old prod content to a cheaper storage tier rather than deleting it."
        ]
      },
      {
        "h": "Rollout, operations and follow-ups",
        "p": [
          "Roll out in waves: stand up the platform, publish golden config (parent pom, settings.xml, .npmrc, pip config, containerd mirror config) through a template repository and the shared CI workflows, migrate the Docker Hub proxy first because it removes daily pain, then move teams format by format. Retire Nexus 2 after importing what still matters. Track adoption by the share of requests that hit upstreams directly from the runners' egress, aiming for zero, and then block direct egress to public registries.",
          "Monitor request rate, error rate (401 and 5xx spikes), latency, blob store free space and replication lag. Likely follow-ups: how to handle a team that needs a new upstream (a request process with security review), what happens during a primary outage (reads continue, publishing waits), and the cost of storage growth (cleanup policies and tiering)."
        ]
      }
    ]
  },
  {
    "id": "pb-m12-maven-nexus-401-checksum",
    "type": "troubleshoot",
    "diff": "M",
    "title": "Maven builds suddenly fail in CI with 401s and checksum errors",
    "tags": [
      "maven",
      "nexus",
      "ci-cd",
      "troubleshooting",
      "jenkins"
    ],
    "prompt": "On Monday morning, about 60 percent of Java builds in Jenkins started failing; the rest pass. Some fail at mvn deploy with: status code: 401, reason phrase: Unauthorized (401) on the maven-releases URL. Others fail during dependency resolution with Could not transfer artifact ... from/to nexus ... and a few with Checksum validation failed, expected ... but is actual .... Over the weekend the security team rotated the Nexus service account password, and the platform team upgraded the Jenkins agent image. Developers' laptop builds work fine. Find the causes and fix them.",
    "hints": [
      "Two changes and at least two symptoms. Split the failing builds by agent image, by error type and by which credentials each job uses before guessing.",
      "Maven matches credentials by id. What exactly is in the settings.xml the failing build used, and where did it come from?",
      "A checksum failure means the bytes Maven got do not match the .sha1 next to them. Get the file with curl and look at it.",
      "Maven remembers failed downloads in the local repository. A fix may not take effect until that memory is cleared."
    ],
    "solution": [
      {
        "h": "Triage: group the failures",
        "p": [
          "Pull the last day's failed builds and tabulate agent image, first error and credential id used. Patterns usually jump out: here, every 401 comes from jobs that use the old nexus-ci credential id and every resolution or checksum error comes from agents on the new image, regardless of job. Laptops work because they use personal credentials and a long-lived ~/.m2 cache.",
          "Reproduce on one agent with full logging rather than reading the whole console: run the failing command with -e -X and capture which settings file was loaded, which mirror matched and which server id credentials were applied."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# which settings, mirror and credentials did Maven actually use?",
            "mvn -B -X -s ci-settings.xml help:effective-settings 2>&1 | grep -iE \"settings|mirror|server|id\"",
            "mvn -B -e -X -s ci-settings.xml deploy 2>&1 | grep -E \"Using (connector|mirror)|Authentication|401\"",
            "",
            "# test the credentials directly against Nexus, outside Maven",
            "curl -s -o /dev/null -w \"%{http_code}\\n\" -u \"$NEXUS_USER:$NEXUS_PASS\" \\",
            "  https://nexus.example.com/service/rest/v1/status/check",
            "curl -sI -u \"$NEXUS_USER:$NEXUS_PASS\" \\",
            "  https://nexus.example.com/repository/maven-public/org/slf4j/slf4j-api/2.0.16/slf4j-api-2.0.16.pom"
          ]
        }
      },
      {
        "h": "Cause 1: the 401s come from stale or unmatched credentials",
        "p": [
          "curl with the credential the failing jobs use returns 401 while the new password returns 200: those jobs bind an old Jenkins credential (nexus-ci) that nobody updated after the rotation, because only the new nexus-deployer credential was changed. Check also the other classic 401 causes: a server id in settings.xml that does not match the distributionManagement or mirror id exactly (Maven then sends no credentials at all), a settings file not being used at all because the job dropped the -s flag, an encrypted password in settings.xml whose settings-security.xml master key is missing on the new image, and a password with characters such as $ or & that a shell or XML file mangles (escape it as &amp; in XML or switch to a token).",
          "Fix: update or remove the stale credential so every job uses the one rotated credential, ideally through a shared library step so the id lives in one place. Confirm with a deploy of a test snapshot."
        ]
      },
      {
        "h": "Cause 2: the new agent image breaks resolution",
        "p": [
          "On the new image, effective-settings shows no mirror: the image no longer bakes ~/.m2/settings.xml into the jenkins user's home (the base image changed the home directory), so Maven goes straight to Maven Central for some artifacts and to http repositories declared in old poms for others. Since Maven 3.8.1 the default http blocker rejects those with a Blocked mirror for repositories error, and requests to Central from the agent network are blocked by the egress proxy, which returns an HTML error page with a 200 status. Maven saves that page as the JAR, its checksum does not match, and you get Checksum validation failed.",
          "Fetch the file the way Maven did and look at it: if file says HTML document or the first bytes are an HTML doctype, a proxy or login page was served instead of the artifact. If the bytes are a truncated JAR, look at proxy timeouts or a Nexus blob-store problem instead; in Nexus, the request log and the component's stored checksum tell you whether the corrupt copy is cached on the server, in which case delete that asset or invalidate the proxy repository's cache so it fetches again."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# inspect what Maven actually downloaded on the agent",
            "f=~/.m2/repository/com/fasterxml/jackson/core/jackson-databind/2.18.2/jackson-databind-2.18.2.jar",
            "file \"$f\"; head -c 200 \"$f\"; sha1sum \"$f\"; cat \"$f.sha1\"",
            "",
            "# failed lookups are cached: find and clear them",
            "find ~/.m2/repository -name \"*.lastUpdated\" | head",
            "find ~/.m2/repository -name \"*.lastUpdated\" -delete",
            "mvn -B -U -s ci-settings.xml clean verify      # -U re-checks remote repos",
            "",
            "# strict checksums in CI so bad bytes always fail loudly",
            "mvn -B -C -s ci-settings.xml clean verify"
          ]
        }
      },
      {
        "h": "Fix",
        "list": [
          "Restore the settings: ship the CI settings.xml from a Config File Provider entry or the repo (ci-settings.xml with ${env.*} credentials) and always pass -s, so it no longer depends on the agent image's home directory.",
          "Mirror everything: mirrorOf * to the Nexus group over https, which also removes the http repositories declared in old poms from the path.",
          "Clean the caches: wipe the poisoned ~/.m2 on the new agents (or use a fresh cache volume), and remove any corrupt asset that Nexus itself cached.",
          "Rerun a sample of failing jobs on the new image and confirm both error types are gone before re-enabling the full queue."
        ],
        "p": [
          "Roll back the agent image first if the business needs builds immediately; then make the fixes above and roll forward."
        ]
      },
      {
        "h": "Prevention",
        "p": [
          "Treat agent images like any other release: a smoke-test job that runs mvn help:effective-settings and a dependency resolution against Nexus must pass before a new image is promoted, and roll it out to a fraction of agents first. Keep CI settings in version control, not baked into images, and run with strict checksums (-C) so corruption fails clearly.",
          "For rotations, keep a single credential per purpose with a documented list of consumers, rotate it with an overlap window (new token valid before the old one is revoked), and alert on a spike of 401s in the Nexus request log. Block direct egress from agents to public registries so a missing mirror fails immediately with a clear error instead of producing HTML disguised as JARs. If you run Nexus Community Edition, also watch its usage against the published limits, because over the limit it stops accepting new components and deploys fail in ways that can look like an auth problem."
        ]
      }
    ]
  },
  {
    "id": "pb-m12-jenkins-nexus-tomcat-war",
    "type": "implement",
    "diff": "M",
    "title": "Write the Jenkinsfile, settings.xml and pom config to publish to Nexus and deploy a WAR to Tomcat",
    "tags": [
      "jenkins",
      "maven",
      "nexus",
      "tomcat",
      "ci-cd"
    ],
    "prompt": "A team has a Maven WAR project (com.example:billing) that developers currently build on laptops and copy to a Tomcat 10.1 server by hand. Write the pipeline pieces: the distributionManagement section of the pom, a ci-settings.xml committed to the repo that contains no secrets, and a declarative Jenkinsfile that builds and tests, publishes snapshots from feature branches and a uniquely versioned release from main to Nexus, then deploys that exact release from Nexus to Tomcat through the manager text API with an approval before the production server. Jenkins has credentials nexus-deployer and tomcat-deployer (username and password). Explain your choices.",
    "hints": [
      "Credentials are matched by id between settings.xml servers and distributionManagement. settings.xml can read environment variables.",
      "Who decides the release version? It must be unique per main build and never rewritten.",
      "Deploy what you published: download the WAR from Nexus by version, not from the workspace.",
      "Single quotes in sh blocks keep secrets out of Groovy interpolation."
    ],
    "solution": [
      {
        "h": "pom.xml: where artifacts go",
        "p": [
          "distributionManagement lives in the pom (or a shared parent) because it describes the project, but it holds only ids and URLs. Maven sends -SNAPSHOT versions to snapshotRepository and everything else to repository. The servlet API is provided because Tomcat supplies it, and finalName keeps the WAR file name stable in target while the version in Nexus still carries the number."
        ],
        "code": {
          "lang": "xml",
          "src": [
            "<groupId>com.example</groupId>",
            "<artifactId>billing</artifactId>",
            "<version>2.3.0-SNAPSHOT</version>",
            "<packaging>war</packaging>",
            "",
            "<dependencies>",
            "  <dependency>",
            "    <groupId>jakarta.servlet</groupId>",
            "    <artifactId>jakarta.servlet-api</artifactId>",
            "    <version>6.0.0</version>          <!-- Servlet 6.0 = Tomcat 10.1 -->",
            "    <scope>provided</scope>",
            "  </dependency>",
            "</dependencies>",
            "",
            "<build><finalName>billing</finalName></build>",
            "",
            "<distributionManagement>",
            "  <repository>",
            "    <id>nexus-releases</id>",
            "    <url>https://nexus.example.com/repository/maven-releases/</url>",
            "  </repository>",
            "  <snapshotRepository>",
            "    <id>nexus-snapshots</id>",
            "    <url>https://nexus.example.com/repository/maven-snapshots/</url>",
            "  </snapshotRepository>",
            "</distributionManagement>"
          ]
        }
      },
      {
        "h": "ci-settings.xml: mirror and credentials without secrets",
        "p": [
          "The file is safe to commit because it reads credentials from environment variables that Jenkins injects. All three ids (the mirror and both distribution repositories) have a matching server entry, which is the usual cause of 401s when one is missing. mirrorOf * sends all resolution through the Nexus group."
        ],
        "code": {
          "lang": "xml",
          "src": [
            "<settings xmlns=\"http://maven.apache.org/SETTINGS/1.2.0\">",
            "  <mirrors>",
            "    <mirror>",
            "      <id>nexus</id>",
            "      <mirrorOf>*</mirrorOf>",
            "      <url>https://nexus.example.com/repository/maven-public/</url>",
            "    </mirror>",
            "  </mirrors>",
            "  <servers>",
            "    <server><id>nexus</id>",
            "      <username>${env.NEXUS_USR}</username><password>${env.NEXUS_PSW}</password></server>",
            "    <server><id>nexus-releases</id>",
            "      <username>${env.NEXUS_USR}</username><password>${env.NEXUS_PSW}</password></server>",
            "    <server><id>nexus-snapshots</id>",
            "      <username>${env.NEXUS_USR}</username><password>${env.NEXUS_PSW}</password></server>",
            "  </servers>",
            "</settings>"
          ]
        }
      },
      {
        "h": "Jenkinsfile",
        "p": [
          "On main the pipeline stamps a unique release version (2.3.BUILD_NUMBER), runs verify, deploys to maven-releases, then deploys that version from Nexus to the test Tomcat and, after an input approval restricted to a release group, to production. On other branches it deploys a snapshot and stops. Secrets appear only inside single-quoted sh blocks, where the shell expands them."
        ],
        "code": {
          "lang": "groovy",
          "src": [
            "pipeline {",
            "  agent { label 'maven' }",
            "  options { timeout(time: 40, unit: 'MINUTES'); disableConcurrentBuilds() }",
            "  environment {",
            "    NEXUS     = credentials('nexus-deployer')          // NEXUS_USR / NEXUS_PSW",
            "    NEXUS_URL = 'https://nexus.example.com'",
            "    MVN       = 'mvn -B -ntp -s ci-settings.xml'",
            "    VERSION   = \"2.3.${env.BUILD_NUMBER}\"",
            "  }",
            "  stages {",
            "    stage('Set release version') {",
            "      when { branch 'main' }",
            "      steps { sh '$MVN versions:set -DnewVersion=$VERSION -DgenerateBackupPoms=false' }",
            "    }",
            "    stage('Build and test') {",
            "      steps { sh '$MVN clean verify' }",
            "      post { always { junit allowEmptyResults: true, testResults: 'target/surefire-reports/*.xml' } }",
            "    }",
            "    stage('Publish') {",
            "      steps { sh '$MVN deploy -DskipTests' }   // snapshot off main, release on main",
            "    }",
            "    stage('Deploy to test') {",
            "      when { branch 'main' }",
            "      steps { deployWar('http://tomcat-test.internal:8080') }",
            "    }",
            "    stage('Approve production') {",
            "      when { branch 'main' }",
            "      steps { input message: \"Deploy billing ${VERSION} to production?\", submitter: 'release-managers' }",
            "    }",
            "    stage('Deploy to production') {",
            "      when { branch 'main' }",
            "      steps { deployWar('http://tomcat-prod.internal:8080') }",
            "    }",
            "  }",
            "  post { failure { echo \"Build ${VERSION} failed; nothing was promoted past the failing stage\" } }",
            "}",
            "",
            "def deployWar(String tomcatUrl) {",
            "  withCredentials([usernamePassword(credentialsId: 'tomcat-deployer',",
            "      usernameVariable: 'TC_USER', passwordVariable: 'TC_PASS')]) {",
            "    withEnv([\"TOMCAT_URL=${tomcatUrl}\"]) {",
            "      sh '''",
            "        set -eu",
            "        url=\"$NEXUS_URL/repository/maven-releases/com/example/billing/$VERSION/billing-$VERSION.war\"",
            "        curl -fsS -u \"$NEXUS_USR:$NEXUS_PSW\" -o billing.war \"$url\"",
            "        curl -fsS -u \"$NEXUS_USR:$NEXUS_PSW\" \"$url.sha1\" -o billing.war.sha1",
            "        echo \"$(cat billing.war.sha1)  billing.war\" | sha1sum -c -",
            "        curl -fsS -u \"$TC_USER:$TC_PASS\" -T billing.war \\",
            "          \"$TOMCAT_URL/manager/text/deploy?path=/billing&update=true\" | tee deploy.out",
            "        grep -q '^OK' deploy.out",
            "        for i in $(seq 1 30); do",
            "          curl -fsS \"$TOMCAT_URL/billing/health\" && exit 0; sleep 2",
            "        done",
            "        echo \"billing did not become healthy\"; exit 1",
            "      '''",
            "    }",
            "  }",
            "}"
          ]
        }
      },
      {
        "h": "Why it is built this way",
        "list": [
          "Unique, CI-owned versions on main mean the release repository's no-redeploy rule is never hit by accident and every deployment maps to one build and one commit.",
          "Deploying from Nexus, with a checksum check, proves the published artifact is the deployable one and makes rollback the same job with an older VERSION.",
          "The manager text API returns a line starting with OK or FAIL with HTTP 200 in both cases, so the script greps for OK instead of trusting curl's exit code alone, then polls a health URL before declaring success.",
          "The input step pauses without holding an agent executor only if you put it outside an agent block in larger set-ups; at scale, declare agent none at the top and give stages their own agents.",
          "The tomcat-deployer user should have only the manager-script role, and the manager app should accept connections only from the Jenkins agents' network."
        ],
        "p": [
          "Follow-ups an interviewer may push on: replace curl deploys with Ansible rolling across several Tomcat nodes behind a load balancer; add a SonarQube gate and a Trivy scan before Publish; and build a container image from the same WAR for a Kubernetes target."
        ]
      }
    ]
  }
]);
