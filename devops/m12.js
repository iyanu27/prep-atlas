window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  "id": "m12",
  "order": 2.5,
  "title": "Build tools, artifacts and app servers",
  "blurb": "What happens between git push and a running Java, Node.js, Python or .NET app in a typical enterprise: build tools and lockfiles, artifact repositories such as Nexus and Artifactory, Tomcat and JVM tuning in containers, and the classic Jenkins, Maven, SonarQube, Nexus and Tomcat pipeline that many interviewers still ask you to draw.",
  "lessons": [
    {
      "id": "build-tools",
      "title": "Build tools for the four enterprise stacks",
      "mins": 150,
      "summary": "Read and fix the builds that enterprise teams actually run: Maven and Gradle for Java, npm and pnpm for Node.js, pip and uv for Python, and the dotnet CLI for .NET. You will know what each tool does in CI, how lockfiles and mirrors make builds repeatable, how SNAPSHOT and release versions differ, how to cache dependencies safely, and how to write a small multi-stage Dockerfile for each stack.",
      "sections": [
        {
          "h": "What a build is, and what CI needs from it",
          "p": [
            "A build turns source code into an artifact you can ship: a JAR or WAR for Java, a package or bundled folder for Node.js, a wheel for Python, a DLL folder or NuGet package for .NET, and usually a container image on top. On the way it resolves dependencies, compiles, runs unit tests and packages the result. Developers run builds on laptops, but DevOps engineers own what happens when the same build runs on a CI agent at 3 a.m. with no human watching.",
            "CI needs four things from a build. It must be non-interactive (no prompts, no progress bars filling the log). It must be repeatable: the same commit should resolve the same dependency versions every time, which is what lockfiles and pinned plugin versions are for. It must be fast, which means caching downloaded dependencies between runs without caching anything that hides a broken build. And it must produce one artifact, with a version, that later stages deploy without rebuilding.",
            "That last point is the build-once rule. You build an artifact once, test it, store it in an artifact repository and promote that exact file or image through test, staging and production. Rebuilding per environment means production runs something that was never tested, because dependency resolution, base images or compiler versions may have changed in between. The ci-cd-pipelines lesson in Build and ship introduced the idea; this module is about the tools that make it real."
          ],
          "list": [
            "Pin the tool version itself: Maven and Gradle wrappers, a .nvmrc or packageManager field, a .python-version file, a global.json for the .NET SDK.",
            "Commit the lockfile for applications: package-lock.json or pnpm-lock.yaml, uv.lock, packages.lock.json, gradle.lockfile when used.",
            "Resolve every dependency through one internal mirror (the artifact-repositories lesson), never straight from the internet in CI.",
            "Make the build fail loudly: non-zero exit code on test failure, no silently skipped tests in the main branch."
          ]
        },
        {
          "h": "Maven: coordinates, the lifecycle, scopes and plugins",
          "p": [
            "Maven describes a project in pom.xml. Every artifact has coordinates: groupId (the organisation, such as com.example), artifactId (the module name) and version. Packaging (jar, war, pom) decides what the build produces. Maven downloads dependencies and plugins from repositories into the local cache at ~/.m2/repository, which is why the first build on a clean agent is slow.",
            "Maven runs a lifecycle of ordered phases. The default lifecycle you meet every day is validate, compile, test, package, verify, install, deploy. Asking for a phase runs every phase before it, so mvn package also compiles and runs tests. install copies the artifact into the local ~/.m2 cache for other local builds, and deploy uploads it to a remote repository such as Nexus. There are separate clean and site lifecycles; mvn clean verify is the usual CI command because it starts from an empty target folder and runs integration checks without publishing anything.",
            "Plugins do the actual work. Each phase is bound to plugin goals: compiler:compile in compile, surefire:test in test, jar:jar or war:war in package, failsafe for integration tests in verify. You can run a goal directly (mvn dependency:tree). Always pin plugin versions in pluginManagement; unpinned plugins fall back to defaults that change with the Maven version and make builds drift.",
            "Dependency scopes control where a library is visible. compile (the default) is needed to build and run. provided is needed to compile but supplied at runtime by the platform, the classic example being the servlet API inside Tomcat. runtime is needed only to run (a JDBC driver). test is only for tests. import is used in dependencyManagement to pull in a BOM, a pom that pins a consistent set of versions, such as the Spring Boot dependencies BOM."
          ],
          "code": {
            "lang": "xml",
            "src": [
              "<project xmlns=\"http://maven.apache.org/POM/4.0.0\">",
              "  <modelVersion>4.0.0</modelVersion>",
              "  <groupId>com.example</groupId>",
              "  <artifactId>orders-api</artifactId>",
              "  <version>1.4.0-SNAPSHOT</version>   <!-- SNAPSHOT = work in progress -->",
              "  <packaging>jar</packaging>",
              "  <properties>",
              "    <maven.compiler.release>21</maven.compiler.release>",
              "    <!-- fixed timestamp inside the JAR: same input, same bytes -->",
              "    <project.build.outputTimestamp>2026-01-01T00:00:00Z</project.build.outputTimestamp>",
              "  </properties>",
              "  <dependencies>",
              "    <dependency>",
              "      <groupId>org.postgresql</groupId>",
              "      <artifactId>postgresql</artifactId>",
              "      <version>42.7.4</version>",
              "      <scope>runtime</scope>           <!-- not on the compile classpath -->",
              "    </dependency>",
              "    <dependency>",
              "      <groupId>org.junit.jupiter</groupId>",
              "      <artifactId>junit-jupiter</artifactId>",
              "      <version>5.11.3</version>",
              "      <scope>test</scope>              <!-- never shipped -->",
              "    </dependency>",
              "  </dependencies>",
              "</project>"
            ]
          }
        },
        {
          "h": "Maven in a company: settings.xml, mirrors, profiles, and Gradle",
          "p": [
            "pom.xml belongs to the project; settings.xml belongs to the machine or CI agent. It lives at ~/.m2/settings.xml (or is passed with -s) and holds things that must not be in the repo: credentials in servers blocks, mirrors, proxies and active profiles. A mirror with mirrorOf set to * sends every repository request, including Maven Central, to your internal Nexus or Artifactory group. That gives you one place to cache, audit and block dependencies, and it keeps builds working when the internet is slow or Central is unreachable.",
            "The id is the glue. A server id in settings.xml must exactly match the id of the mirror or the distributionManagement repository that uses it, or Maven sends no credentials and you get a 401. Since Maven 3.8.1, a built-in mirror blocks plain http repositories, so an old pom pointing at an http URL fails with a blocked mirror error until you move it to https.",
            "Profiles switch configuration on demand (mvn -P release) or by condition (a JDK version, an OS, a property). They are handy for a release profile that signs artifacts and attaches sources. Overused, they make it impossible to know what a build does, so keep them few and named for their purpose. In CI always run Maven with -B (batch mode, no prompts) and --no-transfer-progress (-ntp) to keep logs readable, and use the Maven Wrapper (mvnw plus .mvn/wrapper) so every agent uses the Maven version the project chose.",
            "Gradle is the other big Java build tool and the default for Android. Builds are code (build.gradle.kts in Kotlin or build.gradle in Groovy), tasks form a graph instead of a fixed lifecycle, and it has incremental builds, a local and remote build cache and a configuration cache that make large builds much faster. Dependencies use configurations such as implementation, api, compileOnly (like provided), runtimeOnly and testImplementation. Always use the Gradle Wrapper: ./gradlew build downloads the exact Gradle version from gradle/wrapper/gradle-wrapper.properties, and setting distributionSha256Sum there makes the download verifiable."
          ],
          "code": {
            "lang": "xml",
            "src": [
              "<!-- ~/.m2/settings.xml on a CI agent (credentials come from env vars) -->",
              "<settings>",
              "  <mirrors>",
              "    <mirror>",
              "      <id>nexus</id>                 <!-- must match the server id below -->",
              "      <mirrorOf>*</mirrorOf>         <!-- everything goes through Nexus -->",
              "      <url>https://nexus.example.com/repository/maven-public/</url>",
              "    </mirror>",
              "  </mirrors>",
              "  <servers>",
              "    <server>",
              "      <id>nexus</id>",
              "      <username>${env.NEXUS_USER}</username>",
              "      <password>${env.NEXUS_PASS}</password>",
              "    </server>",
              "  </servers>",
              "</settings>",
              "<!-- usage: ./mvnw -B -ntp -s ci-settings.xml clean verify -->"
            ]
          }
        },
        {
          "h": "Node.js and Python: lockfiles decide what you ship",
          "p": [
            "In Node.js, package.json lists dependency ranges such as ^4.21.0, which allow newer minor and patch versions. package-lock.json records the exact resolved version and integrity hash of every package in the tree. On a laptop, npm install may update the lockfile. In CI, use npm ci: it installs exactly what the lockfile says, deletes any existing node_modules first, and fails if package.json and the lockfile disagree. That failure is a feature, because it catches someone who edited package.json without committing the new lock.",
            "pnpm is common in monorepos. It stores each package version once in a content-addressed store and links it into projects, which saves disk and time, and it is strict about undeclared dependencies. Its CI equivalent is pnpm install --frozen-lockfile. Whatever the manager, point it at your internal registry with an .npmrc registry line, run the build script (npm run build) and the tests, and for production images install only runtime dependencies with npm ci --omit=dev.",
            "Python packaging has moved to pyproject.toml, which declares the project, its dependencies and its build backend. Always isolate dependencies in a virtual environment (python -m venv .venv) instead of the system Python. With plain pip, generate a fully pinned requirements file (pip-tools can do this) and install with --require-hashes for supply-chain safety. Wheels are the built, installable artifact; building from source distributions in CI is slower and may need compilers.",
            "uv, from Astral, has become the default choice for many teams. It is a single fast binary that manages Python versions, virtual environments, dependency resolution and a cross-platform uv.lock. uv sync --locked installs exactly the lockfile and fails if it is stale, uv run executes inside the project environment, and uv build produces wheels. Point pip or uv at your internal PyPI proxy with an index URL setting rather than pypi.org."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "# Node.js in CI",
              "node --version                      # pinned via .nvmrc or the CI image",
              "npm ci                              # exact lockfile install, fails if out of sync",
              "npm test && npm run build",
              "npm ci --omit=dev                   # runtime-only install for the final image",
              "",
              "# pnpm monorepo",
              "pnpm install --frozen-lockfile",
              "",
              "# Python with uv",
              "uv sync --locked                    # create .venv and install exactly uv.lock",
              "uv run pytest -q",
              "uv build                            # dist/*.whl and dist/*.tar.gz",
              "",
              "# Python with plain pip",
              "python -m venv .venv && . .venv/bin/activate",
              "pip install --require-hashes -r requirements.txt"
            ]
          }
        },
        {
          "h": ".NET: restore, build, test, publish",
          "p": [
            "A .NET project is described by a .csproj file (MSBuild XML) that sets the target framework, such as net10.0 for the current LTS, and lists NuGet packages with PackageReference elements. A solution file groups projects. Large repos often use Central Package Management: a Directory.Packages.props at the root pins every package version once, and projects only name the package.",
            "The dotnet CLI maps onto the same steps as other stacks. dotnet restore downloads NuGet packages from the sources listed in nuget.config (point it at your internal NuGet feed). dotnet build compiles. dotnet test runs the test projects. dotnet publish -c Release -o out produces the folder you deploy or copy into an image. You can publish framework-dependent (needs the .NET runtime on the target, smallest output) or self-contained for a given runtime identifier such as linux-x64.",
            "For repeatable restores, set RestorePackagesWithLockFile to true in the project so restore writes packages.lock.json, commit it, and run dotnet restore --locked-mode in CI, which fails if the lockfile would change. Pin the SDK with a global.json so a newer SDK on the agent does not quietly change the build. In CI, run restore once and pass --no-restore to build and test, and --no-build to test, so each step does only its own job."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "dotnet --version                       # SDK chosen by global.json",
              "dotnet restore --locked-mode           # fail if packages.lock.json would change",
              "dotnet build -c Release --no-restore",
              "dotnet test  -c Release --no-build --logger trx",
              "dotnet publish src/Orders.Api -c Release --no-restore -o out",
              "dotnet pack src/Orders.Client -c Release -o nupkgs     # a library -> .nupkg",
              "dotnet nuget push nupkgs/*.nupkg --source internal --api-key \"$NUGET_KEY\""
            ]
          }
        },
        {
          "h": "Versions, reproducibility and caching in CI",
          "p": [
            "Semantic Versioning (MAJOR.MINOR.PATCH) is the common contract for libraries: bump MAJOR for breaking changes, MINOR for new compatible features, PATCH for fixes. npm, NuGet, PyPI and Maven ranges all assume it. For deployable services the version mostly needs to be unique and traceable, so many teams use something like 1.4.0 plus the build number or short commit hash, and tag the commit.",
            "Maven adds a special rule. A version ending in -SNAPSHOT is work in progress: each deploy gets a timestamped unique file, and consumers asking for 1.4.0-SNAPSHOT get the latest one. That is convenient between teams during development but means the same version name resolves to different code over time, so releases and production must never depend on snapshots. A release version such as 1.4.0 is immutable: once deployed to a release repository it must never be overwritten, and Nexus blocks redeploys by default. The maven-release-plugin or a CI step with versions:set, or CI-friendly versions using the revision property, turns a snapshot into a release.",
            "Reproducible means the same source gives the same output bytes. Lockfiles fix the inputs; fixed timestamps (project.build.outputTimestamp in Maven, SOURCE_DATE_EPOCH for many other tools) and pinned base image digests fix the outputs. Full bit-for-bit reproducibility is hard, but getting close lets you verify that an artifact really came from a given commit, which matters for provenance.",
            "Cache dependency downloads, not build outputs you have not verified. The standard pattern is to key the cache on the hash of the lockfile (or pom.xml files) so it changes when dependencies change, with a fallback key for partial hits. Cache ~/.m2/repository, ~/.npm (not node_modules), the pnpm store, the uv cache and ~/.nuget/packages. In Docker builds, BuildKit cache mounts give the same benefit inside the image build without bloating layers."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# GitHub Actions: cache keyed on the lockfile or poms",
              "- uses: actions/checkout@v4",
              "- uses: actions/setup-java@v4",
              "  with:",
              "    distribution: temurin",
              "    java-version: \"21\"",
              "    cache: maven              # keys ~/.m2/repository on the hash of **/pom.xml",
              "- run: ./mvnw -B -ntp clean verify",
              "",
              "- uses: actions/setup-node@v4",
              "  with:",
              "    node-version-file: .nvmrc",
              "    cache: npm                # keys ~/.npm on package-lock.json",
              "- run: npm ci && npm test"
            ]
          }
        },
        {
          "h": "Multi-stage Dockerfiles per stack",
          "p": [
            "A multi-stage Dockerfile builds in a fat image that has the compiler and build tool, then copies only the output into a small runtime image. The final image has no Maven, no SDK, no dev dependencies and no source, which cuts size and attack surface. Order the steps so the dependency manifest is copied and resolved before the source: that layer stays cached until dependencies change, so a code-only change rebuilds in seconds.",
            "Typical pairs: Java builds in maven with a Temurin JDK and runs in eclipse-temurin with a JRE; Node.js builds and runs in node (often the slim or alpine variant) with npm ci --omit=dev in the final stage; Python builds a virtual environment with uv or pip and copies the .venv into a slim Python image; .NET builds in mcr.microsoft.com/dotnet/sdk and runs in mcr.microsoft.com/dotnet/aspnet with the same major version. In every case run as a non-root user and pin base images, ideally by digest in production.",
            "The build in the Dockerfile should match the build in CI. Either CI runs the build and the Dockerfile only copies the artifact (good when you also publish the JAR to Nexus, since both then contain the same file), or the Dockerfile does the build and CI just runs docker build. Pick one per service so you do not compile twice with different settings."
          ],
          "code": {
            "lang": "dockerfile",
            "src": [
              "# Java: build with Maven, run on a JRE",
              "FROM maven:3.9-eclipse-temurin-21 AS build",
              "WORKDIR /src",
              "COPY pom.xml .",
              "RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp dependency:go-offline",
              "COPY src ./src",
              "RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp package -DskipTests",
              "",
              "FROM eclipse-temurin:21-jre",
              "RUN useradd -r -u 10001 app",
              "COPY --from=build /src/target/*.jar /app/app.jar",
              "USER 10001",
              "ENV JAVA_TOOL_OPTIONS=\"-XX:MaxRAMPercentage=75\"",
              "EXPOSE 8080",
              "ENTRYPOINT [\"java\", \"-jar\", \"/app/app.jar\"]",
              "",
              "# .NET: same idea",
              "# FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build",
              "# ... dotnet restore, then dotnet publish -c Release -o /out",
              "# FROM mcr.microsoft.com/dotnet/aspnet:10.0",
              "# COPY --from=build /out /app ; ENTRYPOINT [\"dotnet\", \"/app/Orders.Api.dll\"]"
            ]
          }
        }
      ],
      "cheats": [
        [
          "mvn -B -ntp clean verify",
          "CI build: batch mode, quiet downloads, compile, test and run verify checks without publishing"
        ],
        [
          "mvn dependency:tree -Dincludes=group:artifact",
          "Show which path pulls a given dependency in, for conflicts and CVEs"
        ],
        [
          "mvn -U",
          "Force a fresh check of snapshots and cached failed lookups against remote repos"
        ],
        [
          "provided / runtime / test scope",
          "Supplied by the platform / needed only at runtime / only for tests"
        ],
        [
          "./mvnw, ./gradlew",
          "Wrappers that download and run the build tool version the project pins"
        ],
        [
          "settings.xml mirrorOf *",
          "Route every Maven repository request through one internal mirror"
        ],
        [
          "npm ci",
          "Exact install from package-lock.json; fails if the lock and package.json disagree"
        ],
        [
          "pnpm install --frozen-lockfile",
          "pnpm equivalent of npm ci"
        ],
        [
          "uv sync --locked",
          "Install exactly uv.lock into .venv; fail if the lock is stale"
        ],
        [
          "dotnet restore --locked-mode",
          "Restore from packages.lock.json; fail if it would change"
        ],
        [
          "dotnet publish -c Release -o out",
          "Produce the deployable output folder of a .NET app"
        ],
        [
          "1.4.0-SNAPSHOT vs 1.4.0",
          "Mutable work-in-progress version vs immutable release"
        ]
      ],
      "lab": {
        "goal": "Build the same tiny HTTP API (GET /health returns JSON) in Java with Maven and in Node.js with npm, containerise both with multi-stage Dockerfiles, and prove that dependency caching and lockfiles behave as described. Only Docker is needed; Maven, the JDK and Node run inside containers.",
        "steps": [
          "Java: make a folder java-api with pom.xml (groupId com.example, artifactId hello-api, version 1.0.0-SNAPSHOT, maven.compiler.release 21, and maven-jar-plugin configured with archive, manifest, mainClass com.example.App) and src/main/java/com/example/App.java that starts com.sun.net.httpserver.HttpServer on port 8080 with a /health handler returning {\"status\":\"ok\",\"stack\":\"java\"}. No external dependencies are needed.",
          "Write java-api/Dockerfile from the multi-stage example in this lesson (keep the cache mounts). Run docker build -t hello-java ./java-api and note the time. Change only the response text in App.java and rebuild: the dependency layer should come from cache and the build should be much faster.",
          "Node.js: make node-api with a package.json (name hello-node, scripts start: node server.js) and server.js using express to serve /health with stack node. Generate the lockfile without installing Node locally: docker run --rm -v \"$PWD/node-api\":/app -w /app node:24-alpine npm install express. Commit package.json and package-lock.json.",
          "Write node-api/Dockerfile with two stages: FROM node:24-alpine AS deps, COPY package*.json, RUN npm ci --omit=dev; then FROM node:24-alpine, WORKDIR /app, COPY --from=deps /app/node_modules ./node_modules, COPY server.js package.json ./, USER node, CMD [\"node\", \"server.js\"]. Build it as hello-node.",
          "Run both: docker run -d -p 8081:8080 hello-java and docker run -d -p 8082:3000 hello-node (use whatever port server.js listens on). curl localhost:8081/health and localhost:8082/health.",
          "Compare: docker images hello-java hello-node, then docker run --rm hello-java ls /app and confirm there is no Maven, no source and no ~/.m2 in the runtime image. Also run docker run --rm --entrypoint id hello-java and confirm it is not root.",
          "Break the lock on purpose: edit node-api/package.json to require a different major version of express without updating package-lock.json, rebuild, and read the npm ci error. Restore the file."
        ],
        "check": "Both /health endpoints return JSON naming their stack; the second Java build reuses the dependency layer; the runtime images contain only the app and run as a non-root user; and npm ci refuses to build when package.json and package-lock.json disagree."
      },
      "interview": [
        {
          "q": "Walk me through what happens when you run mvn clean install.",
          "a": "clean deletes the target folder. Then Maven runs the default lifecycle up to install: validate, compile (compiler plugin), test (surefire runs unit tests), package (builds the JAR or WAR), verify (integration checks such as failsafe), and install, which copies the artifact and its pom into the local ~/.m2 repository so other builds on the same machine can use it. Dependencies and plugins are resolved from the configured repositories, normally through a mirror in settings.xml. In CI I would usually run clean verify, or clean deploy on main, because install only helps the local machine."
        },
        {
          "q": "What is the difference between a SNAPSHOT and a release version, and why does it matter for production?",
          "a": "A SNAPSHOT is a moving pointer: each deploy of 1.4.0-SNAPSHOT stores a new timestamped file and consumers get the latest one, so the same version name can mean different code tomorrow. A release such as 1.4.0 is immutable and the release repository should refuse redeploys. Production and any release build must depend only on releases, otherwise you cannot reproduce or audit what you shipped. The maven-enforcer-plugin can fail a release build that still has snapshot dependencies."
        },
        {
          "q": "npm install or npm ci in CI? Why?",
          "a": "npm ci. It installs exactly what package-lock.json records, removes any existing node_modules so the result is clean, and fails if package.json and the lockfile disagree instead of quietly rewriting the lock. That makes builds repeatable and catches uncommitted dependency changes. npm install is for developers changing dependencies. The same idea exists everywhere: pnpm install --frozen-lockfile, uv sync --locked, dotnet restore --locked-mode."
        },
        {
          "q": "How do you make CI builds fast without making them unreliable?",
          "a": "Cache dependency downloads keyed on a hash of the lockfile or build files, so the cache changes exactly when dependencies change, with a restore key for partial hits. Cache the download stores such as ~/.m2, ~/.npm, the uv cache or ~/.nuget/packages, not node_modules or build outputs. Order Dockerfiles so dependency resolution is a separate layer and use BuildKit cache mounts. Beyond caching, use an internal mirror close to the agents, split slow integration tests into a parallel stage, and use tool-level caches such as Gradle's build cache where they are safe. The rule is that a cache can make a build faster but must never change its result."
        },
        {
          "q": "A teammate's build works on their laptop but fails in CI. What do you look at for a Java project?",
          "a": "Differences in the environment first: JDK version (java -version on the agent vs maven.compiler.release), Maven version (are both using the wrapper?), and settings.xml, because the laptop may have a mirror, credentials or profiles that CI lacks. Then the local cache: their ~/.m2 may contain a SNAPSHOT or a locally installed module that CI cannot download, so I ask them to build with an empty repository using -Dmaven.repo.local pointing at a new folder. Finally tests that depend on time zone, locale, ordering or network. I run CI with -e or -X for the exact failing goal."
        },
        {
          "q": "Why multi-stage Docker builds, and what goes in each stage for a .NET or Java app?",
          "a": "So the image you ship contains only what the app needs at runtime. The build stage uses the SDK or Maven-plus-JDK image, restores dependencies in a cached layer, compiles and publishes. The final stage starts from the runtime-only image (aspnet or a JRE), copies the published output, sets a non-root user and the entrypoint. The result is smaller, faster to pull and has far fewer packages for scanners to flag. I keep the major versions of the SDK and runtime images aligned and pin them."
        }
      ],
      "quiz": [
        {
          "q": "Which Maven scope fits the servlet API for a WAR deployed to Tomcat?",
          "options": [
            "compile",
            "runtime",
            "provided",
            "test"
          ],
          "answer": 2,
          "why": "provided means the library is needed to compile but the platform supplies it at runtime, so it is not packaged into the WAR. compile would bundle a second copy that can clash with Tomcat's own; runtime would leave it off the compile classpath; test hides it from main code entirely."
        },
        {
          "q": "A CI job runs npm ci and fails saying package.json and package-lock.json are not in sync. What is the right fix?",
          "options": [
            "Run npm install locally, check the result, and commit the updated package-lock.json",
            "Switch the CI job to npm install",
            "Delete package-lock.json from the repo",
            "Add --force to npm ci"
          ],
          "answer": 0,
          "why": "The lockfile is stale because someone changed package.json without committing the new lock. Updating and committing it restores a repeatable build. Switching to npm install or deleting the lock hides the problem and makes CI resolve versions on its own; --force does not repair a mismatched lock."
        },
        {
          "q": "Why must production releases never depend on SNAPSHOT versions?",
          "options": [
            "Snapshots cannot be stored in Nexus",
            "The same snapshot version can resolve to different code over time, so the build is not reproducible",
            "Snapshots are always slower to download",
            "Maven refuses to compile code with snapshot dependencies"
          ],
          "answer": 1,
          "why": "A SNAPSHOT is a moving target: every deploy adds a newer timestamped file under the same version. Nexus stores them fine in snapshot repositories, speed is not the issue, and Maven compiles them happily, which is exactly why you add an enforcer rule for release builds."
        },
        {
          "q": "What is the best cache key for Maven dependencies in CI?",
          "options": [
            "The branch name",
            "The current date",
            "A fixed string so the cache never changes",
            "A hash of the pom.xml files (or lockfile), with a fallback restore key"
          ],
          "answer": 3,
          "why": "Keying on the dependency manifests means the cache refreshes exactly when dependencies change. Branch names split caches needlessly, dates expire them for no reason, and a fixed key keeps stale content forever."
        }
      ]
    },
    {
      "id": "artifact-repositories",
      "title": "Artifact repositories: Nexus and Artifactory",
      "mins": 140,
      "summary": "Understand why every serious delivery pipeline sits on an artifact repository, and run one. You will design hosted, proxy and group repositories for Maven, npm, PyPI, NuGet and Docker, publish with mvn deploy and distributionManagement, wire CI credentials safely, set cleanup and retention, promote builds between repositories, and know when Nexus, Artifactory or a cloud registry is the right choice.",
      "sections": [
        {
          "h": "Why artifact management exists",
          "p": [
            "Without a repository manager, every build downloads dependencies straight from Maven Central, npmjs.org, PyPI, nuget.org and Docker Hub, and the things you build live on CI agents or in someone's S3 bucket. That breaks in predictable ways: public registries rate-limit or go down and builds stop; a package is deleted or yanked upstream and old releases can no longer be rebuilt; nobody can say which version of an internal library production uses; and there is no single place to block a known-malicious package.",
            "An artifact repository manager fixes that by being the one door for binaries. It caches everything you pull from the internet, so builds are faster and survive upstream outages. It stores everything you build, with a version, checksums and metadata, so the build-once rule has somewhere to keep the one artifact. And it gives security teams one control point for policy: which upstreams are allowed, which components are quarantined, who may publish what.",
            "In interviews, connect it to outcomes: faster and more reliable builds, reproducible releases (you can always fetch the exact 1.4.0 you shipped), audit (who uploaded it and when), supply-chain control, and lower egress and rate-limit pain. The tools are Sonatype Nexus Repository and JFrog Artifactory on the self-hosted side, plus cloud registries such as GitHub Packages, Amazon ECR and CodeArtifact, Azure Container Registry and Azure Artifacts, and Google Artifact Registry."
          ]
        },
        {
          "h": "Hosted, proxy and group repositories",
          "p": [
            "Both Nexus and Artifactory use the same three building blocks. A hosted repository (Artifactory calls it local) stores artifacts you publish: your releases, snapshots, internal npm packages and images. A proxy repository (Artifactory: remote) points at an upstream such as Maven Central and caches what it fetches; after the first download, the next build gets it from the cache. A group repository (Artifactory: virtual) combines several hosted and proxy repositories behind one URL, searched in order.",
            "Each repository has one format, and the format decides the layout and the client protocol: maven2, npm, pypi, nuget, docker, helm, raw, go, apt, yum and others. Clients read from the group and publish to a hosted repository directly. A typical Maven set-up is maven-releases (hosted, redeploy disabled), maven-snapshots (hosted, redeploy allowed), maven-central (proxy) and maven-public (group of all three). A fresh Nexus install creates exactly that Maven set (plus a few NuGet repositories) on first start.",
            "Order inside a group matters. Put your hosted repositories before proxies so an internal package always wins over a public one with the same name, which is your first defence against dependency confusion, where an attacker publishes a public package with your internal name and a higher version. For npm and PyPI also use scoped names (@company/...) or a dedicated namespace, and block those names from being fetched from the public upstream."
          ],
          "list": [
            "Hosted / local: you write to it. Releases immutable, snapshots overwritable.",
            "Proxy / remote: read-through cache of an upstream. Tune metadata and negative-cache timeouts.",
            "Group / virtual: one URL for consumers. Hosted first, then proxies.",
            "Name repositories by format and purpose, for example npm-internal, npm-npmjs, npm-all, docker-releases.",
            "Docker in Nexus needs its own connector port or a path-based or subdomain routing set-up behind a reverse proxy, because the Docker client expects the registry at the host root."
          ]
        },
        {
          "h": "Nexus, Artifactory and the cloud registries in 2026",
          "p": [
            "Sonatype Nexus Repository is the most common self-hosted choice in Java shops. The free edition was called Nexus Repository OSS until version 3.77 in 2025, when Sonatype renamed it Community Edition. Community Edition added PostgreSQL support but also introduced usage limits: Sonatype publishes thresholds on stored components and daily requests (on the order of 100,000 components and 200,000 requests a day when this lesson was written), and once you exceed them and a grace period ends, it stops accepting new components until usage drops or you buy Pro. Check the current limits on Sonatype's site before you size a deployment; they have already been adjusted once. Nexus Repository Pro adds high availability, staging and promotion features, user tokens, support and no usage caps.",
            "JFrog Artifactory is the other heavyweight, common in large multi-language enterprises. It supports a very wide range of formats, has strong replication between sites, rich metadata and properties on artifacts, an Artifactory Query Language for automation, and build info that records which build produced which artifacts from which dependencies. The full product is commercial, either self-hosted or as JFrog's SaaS platform, and it bundles neighbouring products such as Xray for scanning.",
            "Cloud registries are often enough for smaller or single-cloud teams. GitHub Packages covers npm, Maven, NuGet, RubyGems and containers next to your code. Amazon ECR is the default for container images on AWS, and AWS CodeArtifact covers Maven, npm, PyPI and NuGet with upstream proxying. Azure has ACR for images and Azure Artifacts for packages; Google Artifact Registry covers images and language packages. The trade-off: no servers to run and IAM-native auth, but less flexibility, per-request or storage costs, and a separate product per cloud. Companies with many languages, on-premises networks or several clouds usually still run Nexus or Artifactory."
          ]
        },
        {
          "h": "Publishing Maven artifacts: distributionManagement and settings.xml",
          "p": [
            "mvn deploy runs the whole lifecycle and then uploads the artifact, its pom and checksum files to a remote repository. Where it goes comes from distributionManagement in the pom: one repository for releases and one snapshotRepository. Maven picks the snapshot repository automatically when the version ends in -SNAPSHOT. Put distributionManagement in a shared parent pom so 200 services do not each repeat it.",
            "Credentials never go in the pom. Each repository in distributionManagement has an id, and Maven looks for a server with the same id in settings.xml for the username and password. In CI, the settings file references environment variables that the pipeline injects from its secret store, so the secret never touches the repo or the log.",
            "Two server-side rules make this safe. The release repository has redeploy disabled, so pushing 1.4.0 twice fails with an HTTP 400; that protects immutability, and the fix is always a new version, never deleting and re-uploading. The deploy user has only add and edit rights on hosted repositories it needs, and is not an admin. Keep a separate read-only account (or anonymous read inside the network) for builds that only consume."
          ],
          "code": {
            "lang": "xml",
            "src": [
              "<!-- in the parent pom: where artifacts go -->",
              "<distributionManagement>",
              "  <repository>",
              "    <id>nexus-releases</id>",
              "    <url>https://nexus.example.com/repository/maven-releases/</url>",
              "  </repository>",
              "  <snapshotRepository>",
              "    <id>nexus-snapshots</id>",
              "    <url>https://nexus.example.com/repository/maven-snapshots/</url>",
              "  </snapshotRepository>",
              "</distributionManagement>",
              "",
              "<!-- in CI settings.xml: credentials matched by id -->",
              "<servers>",
              "  <server><id>nexus-releases</id>",
              "    <username>${env.NEXUS_USER}</username><password>${env.NEXUS_PASS}</password></server>",
              "  <server><id>nexus-snapshots</id>",
              "    <username>${env.NEXUS_USER}</username><password>${env.NEXUS_PASS}</password></server>",
              "</servers>"
            ]
          }
        },
        {
          "h": "The other formats: npm, PyPI, NuGet and Docker",
          "p": [
            "Every client has its own way to point at a repository and authenticate, and in CI you generate that config from secrets at run time. npm reads .npmrc: a registry line for the group URL and an auth token line for the host; publishConfig in package.json sends npm publish to the hosted repository. Python tools take an index URL for installs (pip --index-url, or an index setting in uv) and twine upload or uv publish with a repository URL for publishing. NuGet reads sources from nuget.config and pushes with dotnet nuget push and an API key.",
            "Docker is different because the registry is addressed by hostname. In Nexus you create a docker hosted repository with an HTTP connector port (or put it behind a reverse proxy on its own hostname), then docker login and push to host:port/image:tag. A docker proxy repository in front of Docker Hub is one of the quickest wins in any company, because it removes Docker Hub pull rate limits from CI. Point it out explicitly in a design: base images come through the proxy, built images go to the hosted repository.",
            "Whatever the format, the pattern is the same: consumers read from one group URL, publishers write to one hosted repository, and the credentials come from the CI secret store into a config file that is created at the start of the job and thrown away at the end."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "# npm: install via the group, publish to hosted",
              "cat > .npmrc <<EOF",
              "registry=https://nexus.example.com/repository/npm-all/",
              "//nexus.example.com/repository/:_auth=${NPM_AUTH_B64}",
              "EOF",
              "npm ci && npm publish --registry https://nexus.example.com/repository/npm-internal/",
              "",
              "# Python",
              "pip install --index-url https://nexus.example.com/repository/pypi-all/simple app-deps",
              "uv publish --publish-url https://nexus.example.com/repository/pypi-internal/ dist/*",
              "",
              "# NuGet",
              "dotnet nuget push out/*.nupkg --source https://nexus.example.com/repository/nuget-internal/ --api-key \"$NUGET_KEY\"",
              "",
              "# Docker (hosted repo on connector port 8082)",
              "echo \"$NEXUS_PASS\" | docker login nexus.example.com:8082 -u \"$NEXUS_USER\" --password-stdin",
              "docker push nexus.example.com:8082/orders-api:1.4.0"
            ]
          }
        },
        {
          "h": "Credentials, cleanup, promotion and provenance",
          "p": [
            "Treat repository credentials like any production secret. Use a dedicated service account per CI system or per team with least privilege: read on groups, write only to that team's hosted repositories, never delete. Prefer tokens over passwords where available (Nexus Pro user tokens, Artifactory access tokens, or cloud IAM with OIDC for ECR, CodeArtifact and Artifact Registry) so a leak can be revoked without breaking a human login. Rotate on a schedule and when people leave, and alert on 401 spikes, which are often the first sign of a rotation that missed a pipeline.",
            "Storage grows without limit unless you clean it. Snapshots and feature-branch images are the main offenders. Set cleanup policies by age and last download (for example remove snapshots older than 30 days, and keep only the last N builds), run the snapshot-removal and blob-store compact tasks in Nexus, and use lifecycle policies in ECR. Releases are different: keep anything that was ever deployed to production for as long as audit and rollback require, often years. Retention is a policy decision with compliance input, not just a disk problem.",
            "Promotion moves a tested artifact to a more trusted place instead of rebuilding it. Common patterns: separate hosted repositories per stage (docker-dev, docker-staging, docker-prod) with CI copying the same digest forward after each gate; or tags and properties on one artifact (Artifactory properties, Nexus tags) recording which gates it passed. Deploy jobs for production read only from the trusted repository, so nothing reaches prod that did not go through the gates.",
            "Provenance answers where an artifact came from. Record the commit, build URL and dependency list with each artifact; generate an SBOM (CycloneDX or SPDX) at build time and store it next to the artifact; sign images with cosign and publish SLSA build provenance attestations so deploy-time policy can verify them. Checksums prove a file was not corrupted; signatures and attestations prove who built it and how."
          ]
        }
      ],
      "cheats": [
        [
          "hosted / local",
          "Repository you publish your own artifacts to"
        ],
        [
          "proxy / remote",
          "Read-through cache of an upstream registry such as Maven Central or Docker Hub"
        ],
        [
          "group / virtual",
          "One URL that searches several repositories in order; hosted before proxy"
        ],
        [
          "mvn deploy",
          "Run the lifecycle, then upload artifact, pom and checksums to distributionManagement"
        ],
        [
          "distributionManagement repository / snapshotRepository",
          "Upload targets for release and -SNAPSHOT versions"
        ],
        [
          "settings.xml server id",
          "Credentials for a repository; must match the repo or mirror id exactly"
        ],
        [
          "Disable redeploy",
          "Nexus release-repo policy; a second upload of the same version returns 400"
        ],
        [
          "/nexus-data/admin.password",
          "Initial admin password inside the Nexus container, deleted after setup"
        ],
        [
          "Cleanup policy + compact blob store task",
          "Mark old components for deletion, then actually reclaim disk"
        ],
        [
          "Dependency confusion",
          "Public package with an internal name wins resolution; fix with group order and scoped names"
        ],
        [
          "SBOM + cosign + SLSA provenance",
          "What is inside, who signed it, how it was built"
        ]
      ],
      "lab": {
        "goal": "Run Nexus Repository Community Edition in Docker, make Maven resolve everything through it as a proxy of Maven Central, deploy a SNAPSHOT twice and a release once, and watch the release repository refuse an overwrite. Needs Docker and about 3 GB of free memory.",
        "steps": [
          "Start Nexus on its own network: docker network create ci, then docker run -d --name nexus --network ci -p 8081:8081 -v nexus-data:/nexus-data sonatype/nexus3. Wait until docker logs nexus shows Started Sonatype Nexus (a minute or two), then read the admin password with docker exec nexus cat /nexus-data/admin.password.",
          "Open http://localhost:8081, sign in as admin, set a new password and allow anonymous read for this lab. Under Repositories, confirm maven-releases, maven-snapshots, maven-central and maven-public exist. Create a user ci-deployer with a role that has nx-repository-view-maven2-*-* privileges (browse, read, add, edit) so it is not an admin.",
          "Generate a project with Maven running in a container: docker run --rm -v \"$PWD\":/w -w /w maven:3.9-eclipse-temurin-21 mvn -B archetype:generate -DgroupId=com.example -DartifactId=demo-lib -DarchetypeArtifactId=maven-archetype-quickstart -DinteractiveMode=false. Add the distributionManagement block from this lesson to demo-lib/pom.xml with URLs http://nexus:8081/repository/maven-releases/ and http://nexus:8081/repository/maven-snapshots/ and ids nexus-releases and nexus-snapshots.",
          "Write ci-settings.xml with a mirror (id nexus, mirrorOf *, url http://nexus:8081/repository/maven-public/) and servers for nexus-releases and nexus-snapshots using ${env.NEXUS_USER} and ${env.NEXUS_PASS}. The http blocker added in Maven 3.8.1 targets http repositories that are not already covered by your own mirror, so an http mirror with mirrorOf * works for a local lab; real servers use https.",
          "Deploy the snapshot from inside the ci network: docker run --rm --network ci -e NEXUS_USER=ci-deployer -e NEXUS_PASS=yourpass -v \"$PWD/demo-lib\":/w -v \"$PWD/ci-settings.xml\":/s.xml -w /w maven:3.9-eclipse-temurin-21 mvn -B -ntp -s /s.xml deploy. Run it a second time. Browse maven-snapshots in the UI: two timestamped JARs under 1.0-SNAPSHOT. Browse maven-central: junit and the plugins were cached there by the first build.",
          "Make a release: change the version in pom.xml to 1.0.0 and run the same deploy command. It lands in maven-releases. Run it again unchanged and read the error: the second upload is rejected with a 400 because redeploy is disabled.",
          "Break auth on purpose: rerun with NEXUS_PASS=wrong and a new version (1.0.1). Note the 401 in the Maven output, then check that the read-only part of the build still worked because anonymous read is allowed."
        ],
        "check": "maven-central shows cached Central artifacts; maven-snapshots holds two timestamped builds of 1.0-SNAPSHOT; maven-releases holds exactly one 1.0.0 and refused the second upload with HTTP 400; and a wrong password fails the deploy with 401 while resolution still succeeds."
      },
      "interview": [
        {
          "q": "Why would a company run Nexus or Artifactory instead of pulling straight from Maven Central and Docker Hub?",
          "a": "Reliability, speed, control and audit. A proxy cache keeps builds working when an upstream is slow, rate-limited or down, and makes repeated downloads local. Hosted repositories give built artifacts a permanent versioned home so we build once and promote, and can always fetch the exact release we shipped. It is one choke point for supply-chain policy, such as blocking a malicious package or a vulnerable version, and one place to see who published what. The cost is another stateful service to run, back up and keep available, which is why some smaller teams use a cloud registry instead."
        },
        {
          "q": "Explain hosted, proxy and group repositories and how you would lay them out for npm.",
          "a": "Hosted stores what we publish, proxy caches an upstream, and group merges several behind one URL. For npm I would create npm-internal (hosted, for @company scoped packages), npm-npmjs (proxy of the public registry) and npm-all (group with npm-internal first). Developers and CI install from npm-all and publish only to npm-internal. I would also block the @company scope from resolving upstream, so nobody can win a dependency-confusion attack by publishing that name publicly."
        },
        {
          "q": "A team wants to delete release 2.3.0 from Nexus and re-upload it because they found a bug. What do you say?",
          "a": "No: releases are immutable, and the release repository disables redeploy for that reason. Other services or environments may already have pulled 2.3.0, caches may hold it, and an audit would show two different files for one version, so nobody could say which one ran in production. The fix is to release 2.3.1 with the bug fixed and, if 2.3.0 is dangerous, mark it as deprecated or block it with a policy. Mutable versions are what SNAPSHOT is for."
        },
        {
          "q": "How do you stop artifact storage from growing forever without losing what you need?",
          "a": "Separate by lifecycle. Snapshots, pull-request builds and dev images get cleanup policies by age and last-download date, or keep-last-N, and the blob store compact task reclaims the space. Releases that ever reached production are kept for the audit and rollback window that compliance defines. I also cap proxy caches for formats that grow fast, such as Docker. Before turning on deletion I run the policy in preview to see what it would remove, and I make sure the deploy pipeline never depends on something a cleanup could delete."
        },
        {
          "q": "What does artifact promotion mean and how would you implement it?",
          "a": "Promotion is moving the same tested artifact to a more trusted stage instead of rebuilding it. I use separate hosted repositories per stage, such as docker-dev and docker-prod, with production deploys only allowed to pull from docker-prod. After each gate passes, CI copies the image by digest (crane copy or the repository's promotion API) or the Maven artifact by coordinates to the next repository and records the gate in metadata. The production deploy references the digest, so what was tested is bit-for-bit what runs."
        }
      ],
      "quiz": [
        {
          "q": "Developers should resolve dependencies from which kind of repository?",
          "options": [
            "The hosted release repository",
            "A group that contains hosted repositories first, then proxies",
            "Directly from the proxy of Maven Central",
            "Whichever repository the last team member used"
          ],
          "answer": 1,
          "why": "A group gives one URL that finds internal and cached public artifacts, and putting hosted first protects against dependency confusion. The hosted repository alone misses public dependencies, and pointing straight at a proxy misses internal ones."
        },
        {
          "q": "mvn deploy fails with HTTP 401 Unauthorized. What is the most common cause?",
          "options": [
            "The release repository disables redeploy",
            "Maven Central is down",
            "The server id in settings.xml does not match the repository id in distributionManagement, or the credentials are wrong",
            "The pom has no packaging element"
          ],
          "answer": 2,
          "why": "401 means no valid credentials were sent. Maven matches credentials by id, so a mismatch sends none. A redeploy refusal is a 400, Central outages give connection or 5xx errors, and packaging defaults to jar."
        },
        {
          "q": "What happened to Nexus Repository OSS in 2025?",
          "options": [
            "It was renamed Community Edition, gained PostgreSQL support and introduced usage limits",
            "It was discontinued with no free replacement",
            "It became fully identical to Nexus Pro",
            "It was merged into Artifactory"
          ],
          "answer": 0,
          "why": "From version 3.77 the free edition is Community Edition. It has published limits on components and requests, beyond which it stops accepting new components after a grace period; Pro removes them. It is still a separate Sonatype product."
        },
        {
          "q": "Which practice best supports the rule that what is tested is exactly what reaches production?",
          "options": [
            "Rebuild the image from the same Git tag in each environment",
            "Use latest tags in the production manifest",
            "Allow redeploys in the release repository",
            "Copy the same image digest from a staging repository to a production repository after the gates pass"
          ],
          "answer": 3,
          "why": "Promoting the same digest guarantees identical bits. Rebuilding can pull different dependencies, latest is mutable, and redeploys break immutability."
        }
      ]
    },
    {
      "id": "app-servers-tomcat",
      "title": "Application servers: running Java apps on Tomcat",
      "mins": 140,
      "summary": "Run and support the JVM web apps that still carry most enterprise traffic. You will know how Tomcat is put together and configured, the difference between a WAR on a shared server and a Spring Boot executable JAR, how to deploy safely, how to size JVM memory and garbage collection inside containers, where logs go, how TLS and proxies fit, and how Tomcat runs on Docker and Kubernetes, with a short comparison to Kestrel, IIS and PM2.",
      "sections": [
        {
          "h": "What an application server does, and which Tomcat you are looking at",
          "p": [
            "A Java web app does not open sockets and parse HTTP itself. It implements the Servlet API (servlets, filters, listeners) and a servlet container accepts connections, manages threads, parses requests, maps URLs to the right app and calls its code. Apache Tomcat is the most widely used container. Jetty and Undertow are alternatives. Full Jakarta EE servers such as WildFly and JBoss EAP, Open Liberty and WebSphere Liberty, and Oracle WebLogic add more APIs (transactions, messaging, EJB) and are common in banks and insurers with older estates.",
            "Know the version lines, because they decide which apps will run. Tomcat 9 implements Servlet 4 with the old javax.* package names. Tomcat 10.1 implements Jakarta EE 10 (Servlet 6.0) and needs Java 11 or newer. Tomcat 11 implements Jakarta EE 11 (Servlet 6.1) and needs Java 17 or newer. The javax to jakarta rename is the big break: a WAR compiled against javax.servlet will not run on Tomcat 10 or 11 without being migrated (Tomcat offers a migration tool, and a legacy-app folder that converts WARs on deploy). In interviews, mentioning this shows you have actually upgraded a Java estate.",
            "Many modern Java services do not deploy to a separate Tomcat at all. A Spring Boot app built as an executable JAR embeds Tomcat (or Jetty or Undertow) and is started with java -jar. The same concepts still apply inside it: connectors, thread pools, access logs and JVM memory. Only the configuration moves from server.xml into application properties."
          ]
        },
        {
          "h": "Tomcat architecture and its config files",
          "p": [
            "Tomcat's configuration mirrors its object tree. A Server contains one or more Services. A Service pairs one or more Connectors with one Engine. A Connector (the Coyote component) listens on a port and speaks a protocol: HTTP/1.1 on 8080 by default, optionally HTTPS or HTTP/2, and historically AJP. The Engine (Catalina, the servlet container itself) routes requests to a Host by hostname, and the Host routes to a Context, which is one deployed web app, by URL path. Jasper compiles JSP pages into servlets at runtime.",
            "On disk, CATALINA_HOME holds the Tomcat binaries and CATALINA_BASE holds one instance's config and state; they are the same folder unless you run several instances from one install. Key folders: bin (catalina.sh, and setenv.sh which you create for JVM options), conf (server.xml for the tree above, context.xml for defaults applied to every app, web.xml defaults, tomcat-users.xml for the built-in user store, logging.properties), webapps (deployed apps), logs, work (compiled JSPs) and lib (jars shared by all apps, such as a JDBC driver for a container-managed connection pool).",
            "A few settings matter in production. The connector's maxThreads caps concurrent requests (default 200) and acceptCount queues the rest; connectionTimeout limits slow clients. The AJP connector is disabled by default since the Ghostcat vulnerability in 2020; leave it off unless you know you need it, and then require a secret. Disable the shutdown port (port -1 on the Server element) or bind it to localhost. Remove the default example apps and the docs from production images."
          ],
          "code": {
            "lang": "xml",
            "src": [
              "<!-- conf/server.xml (trimmed) -->",
              "<Server port=\"-1\" shutdown=\"SHUTDOWN\">              <!-- no shutdown port -->",
              "  <Service name=\"Catalina\">",
              "    <Connector port=\"8080\" protocol=\"HTTP/1.1\"",
              "               maxThreads=\"200\" acceptCount=\"100\"",
              "               connectionTimeout=\"20000\" />",
              "    <Engine name=\"Catalina\" defaultHost=\"localhost\">",
              "      <Host name=\"localhost\" appBase=\"webapps\"",
              "            unpackWARs=\"true\" autoDeploy=\"false\">  <!-- no hot deploy in prod -->",
              "        <!-- trust X-Forwarded-For/Proto from the reverse proxy -->",
              "        <Valve className=\"org.apache.catalina.valves.RemoteIpValve\"",
              "               internalProxies=\"10\\.0\\.\\d+\\.\\d+\" />",
              "        <Valve className=\"org.apache.catalina.valves.AccessLogValve\"",
              "               directory=\"logs\" prefix=\"access\" suffix=\".log\"",
              "               pattern=\"%a %t &quot;%r&quot; %s %b %D\" />",
              "      </Host>",
              "    </Engine>",
              "  </Service>",
              "</Server>"
            ]
          }
        },
        {
          "h": "WAR on a shared server vs executable JAR",
          "p": [
            "A WAR (web archive) is a zip with a fixed layout: WEB-INF/classes for compiled code, WEB-INF/lib for dependency jars, an optional WEB-INF/web.xml, plus static files. It contains the app but not the server, so the servlet API is a provided dependency. The traditional model is one long-lived Tomcat per VM hosting several WARs, operated by a middleware or platform team, with developers handing over a WAR.",
            "An executable JAR from Spring Boot contains the app, its dependencies and an embedded server. It runs anywhere there is a JVM, the app team controls the server version and settings, and each service is its own process, which maps cleanly to one container per service. This is the default for new services and for Kubernetes. Spring Boot can still build a WAR (packaging war, a SpringBootServletInitializer subclass, and the Tomcat starter in provided scope) when the company standard is a shared app server.",
            "The trade-offs to state in an interview: shared Tomcat saves memory and lets a central team patch the server once, but apps share a JVM, so one memory leak or a thread-pool exhaustion takes down its neighbours, and upgrades need every app to be ready. Embedded servers isolate failures and let each team move at its own pace, at the cost of more JVMs and the need for every team to keep its embedded server patched, which dependency scanning and a shared parent pom handle."
          ]
        },
        {
          "h": "Deploying a WAR: file drop, manager app and safer patterns",
          "p": [
            "File drop: copy app.war into webapps and, if the Host has autoDeploy on, Tomcat notices, unpacks it and starts it at the context path /app. The file name becomes the path, ROOT.war is served at /, and a name such as app##002.war uses parallel deployment, where new sessions go to version 002 while existing sessions finish on the old one. With autoDeploy off, the app deploys at the next restart.",
            "Manager app: Tomcat ships a web app at /manager. Its HTML interface needs the manager-gui role and its text API (used by scripts and Jenkins) needs manager-script, both granted in tomcat-users.xml or an external realm. The manager's own META-INF/context.xml restricts access to localhost with a RemoteAddrValve; widen it only to your CI network, never the internet, and never give one user both roles. Deploy with an HTTP PUT of the WAR to /manager/text/deploy.",
            "Hot redeploys on a long-running JVM are a classic source of class-loader leaks: each redeploy can leave the old app's classes pinned in memory until the server runs out of metaspace. Mature teams therefore deploy by restarting the instance with the new WAR (through Ansible or a VM image), taking nodes out of the load balancer one at a time, or move to immutable container images where a deploy is always a fresh JVM."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "# conf/tomcat-users.xml (lab only; use a real realm or vault-backed secret in prod)",
              "#   <role rolename=\"manager-script\"/>",
              "#   <user username=\"deployer\" password=\"change-me\" roles=\"manager-script\"/>",
              "",
              "# deploy or replace /orders through the text API",
              "curl -fsS -u \"deployer:$TOMCAT_PASS\" -T target/orders.war \\",
              "  \"http://tomcat.internal:8080/manager/text/deploy?path=/orders&update=true\"",
              "# OK - Deployed application at context path [/orders]",
              "",
              "curl -fsS -u \"deployer:$TOMCAT_PASS\" \"http://tomcat.internal:8080/manager/text/list\"",
              "curl -fsS -u \"deployer:$TOMCAT_PASS\" \"http://tomcat.internal:8080/manager/text/undeploy?path=/orders\"",
              "",
              "# file drop alternative",
              "cp target/orders.war \"$CATALINA_BASE/webapps/orders.war\""
            ]
          }
        },
        {
          "h": "JVM memory and GC inside containers",
          "p": [
            "The JVM uses more memory than the heap: metaspace for class metadata, thread stacks (about 1 MB each by default, so 200 Tomcat threads add up), the code cache, direct buffers used by networking, and the garbage collector's own structures. If you set the heap with -Xmx close to the container limit, the total process goes over the limit and the kernel kills it. In Kubernetes that shows as OOMKilled with exit code 137, with no Java stack trace at all, which confuses people who expect an OutOfMemoryError.",
            "Modern JVMs (Java 10 and later, and late Java 8 updates) read the container's cgroup limits. By default the maximum heap is only 25 percent of the container memory, which wastes most of it. The usual fix is -XX:MaxRAMPercentage set to around 70 to 75, leaving the rest for non-heap memory; lower it for apps with many threads or large direct buffers. Prefer percentages over a hard -Xmx in images, so the same image works when someone changes the memory limit.",
            "G1 is the default collector and the right choice for most services. The JVM silently picks the Serial collector when it sees fewer than two CPUs and under about 2 GB of memory, so very small CPU limits change GC behaviour; give JVM pods at least a couple of CPUs or set the collector explicitly. ZGC (generational in current JDKs) gives very short pauses for large heaps. Add -XX:+ExitOnOutOfMemoryError so a JVM that hits a heap OOM exits and gets restarted instead of limping along, and -XX:+HeapDumpOnOutOfMemoryError with a path on a volume when you need to analyse the leak.",
            "Where to put the flags: for a standalone Tomcat, in bin/setenv.sh as CATALINA_OPTS (used only when starting the server; JAVA_OPTS also applies to the stop command). For any JVM in a container, JAVA_TOOL_OPTIONS is picked up automatically, which is handy in Kubernetes env vars. Check what the JVM actually decided with jcmd PID VM.flags or java -XX:+PrintFlagsFinal -version inside the container."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "# $CATALINA_BASE/bin/setenv.sh",
              "CATALINA_OPTS=\"$CATALINA_OPTS \\",
              "  -XX:MaxRAMPercentage=75 \\",
              "  -XX:+ExitOnOutOfMemoryError \\",
              "  -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/dumps \\",
              "  -Xlog:gc*:file=/usr/local/tomcat/logs/gc.log:time,uptime:filecount=5,filesize=10m\"",
              "export CATALINA_OPTS",
              "",
              "# what did the JVM pick inside a 1 GiB container?",
              "docker run --rm -m 1g eclipse-temurin:21-jre \\",
              "  java -XX:MaxRAMPercentage=75 -XX:+PrintFlagsFinal -version | grep -E \"MaxHeapSize|UseG1GC\""
            ]
          }
        },
        {
          "h": "Logs, TLS at the proxy, and Tomcat on Docker and Kubernetes",
          "p": [
            "A standalone Tomcat writes catalina.out (stdout and stderr when started with catalina.sh start), dated catalina and localhost logs from Java logging, and access logs from the AccessLogValve. On VMs, rotate them with logrotate or Tomcat's own dated files and ship them with an agent. In containers, run catalina.sh run in the foreground (the official image does this) so server logs go to stdout, and configure the app to log JSON to stdout too.",
            "Terminate TLS at a reverse proxy or load balancer (NGINX, HAProxy, an ALB, an ingress controller) rather than in Tomcat: certificates are managed in one place and Tomcat stays plain HTTP inside a private network. Tomcat then sees the proxy's address and http as the scheme, so redirects break and audit logs show the wrong client IP. Fix that with the RemoteIpValve, which trusts X-Forwarded-For and X-Forwarded-Proto from known proxies; in Spring Boot set server.forward-headers-strategy. The nginx-reverse-proxy lesson in Build and ship covers the proxy side.",
            "In Docker, the official tomcat image tags combine Tomcat and JDK versions (for example 10.1 with a Temurin JDK 21). Its webapps folder is empty on purpose; the default apps, including manager, sit in webapps.dist. Build your own image FROM a pinned tag, COPY your WAR to webapps/ROOT.war, add setenv.sh, and run as a non-root user. In Kubernetes, use a readiness probe on a real health URL so the pod gets traffic only after the app has started (JVM apps can take tens of seconds; add a startupProbe rather than a long liveness delay), set memory requests equal to limits for predictable heap sizing, and give a terminationGracePeriodSeconds long enough for in-flight requests, with a short preStop sleep so the endpoint is removed before Tomcat stops."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# container spec fragment for a Tomcat or Spring Boot pod",
              "containers:",
              "  - name: orders",
              "    image: registry.example.com/orders:1.4.0",
              "    env:",
              "      - name: JAVA_TOOL_OPTIONS",
              "        value: \"-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError\"",
              "    resources:",
              "      requests: { cpu: \"500m\", memory: \"1Gi\" }",
              "      limits:   { memory: \"1Gi\" }",
              "    startupProbe:   { httpGet: { path: /health, port: 8080 }, failureThreshold: 30, periodSeconds: 5 }",
              "    readinessProbe: { httpGet: { path: /health, port: 8080 }, periodSeconds: 10 }",
              "    lifecycle:",
              "      preStop: { sleep: { seconds: 10 } }   # let endpoints update first"
            ]
          }
        },
        {
          "h": "The same job in other stacks: Kestrel, IIS and PM2",
          "p": [
            "ASP.NET Core apps have their own built-in web server, Kestrel, much like Spring Boot's embedded Tomcat. In Linux containers Kestrel serves directly behind an ingress or proxy; the official .NET images listen on port 8080 by default and run as a non-root user. On Windows servers, IIS often sits in front using the ASP.NET Core Module, either hosting the app inside the IIS worker process (in-process, faster) or forwarding to a separate Kestrel process. Older .NET Framework apps only run on IIS on Windows, which is a common reason they stay on VMs.",
            "Node.js apps are a single process with a single main thread. On VMs, teams use PM2 to keep them running, restart them on crash, run one worker per CPU in cluster mode, rotate logs and reload with zero downtime. In containers that job belongs to the orchestrator: run one node process per container, let Kubernetes restart it and scale replicas, and skip PM2 (or use its pm2-runtime mode only if you need its features). The general rule holds for every stack: on VMs a process manager or app server supervises the app; in containers the platform does."
          ]
        }
      ],
      "cheats": [
        [
          "CATALINA_HOME / CATALINA_BASE",
          "Tomcat install folder / one instance's conf, logs, webapps"
        ],
        [
          "conf/server.xml",
          "Server, Service, Connector, Engine, Host: ports, threads, valves"
        ],
        [
          "conf/context.xml, META-INF/context.xml",
          "Defaults for all apps / per-app settings such as resources and valves"
        ],
        [
          "bin/setenv.sh with CATALINA_OPTS",
          "Where JVM flags for Tomcat go; created by you, read by catalina.sh"
        ],
        [
          "webapps/ROOT.war, app##002.war",
          "Serve at /; parallel deployment of a new version"
        ],
        [
          "manager-script role, /manager/text/deploy",
          "Scripted deploy through the manager app"
        ],
        [
          "-XX:MaxRAMPercentage=75",
          "Heap as a share of the container limit instead of a fixed -Xmx"
        ],
        [
          "-XX:+ExitOnOutOfMemoryError",
          "Crash and restart on heap OOM instead of running broken"
        ],
        [
          "jcmd PID VM.flags / GC.heap_info",
          "See the JVM's real settings and heap use at runtime"
        ],
        [
          "Exit code 137 + OOMKilled",
          "The kernel killed the process for exceeding its memory limit"
        ],
        [
          "RemoteIpValve",
          "Trust X-Forwarded-For and -Proto from known proxies"
        ],
        [
          "javax vs jakarta",
          "Tomcat 9 vs Tomcat 10.1 and 11 servlet package names; not binary compatible"
        ]
      ],
      "lab": {
        "goal": "Run Tomcat 10.1 in Docker, deploy a WAR by file drop, then reproduce and fix a container memory misconfiguration: a heap setting larger than the container limit gets the JVM OOMKilled, and a percentage-based heap with ExitOnOutOfMemoryError turns it into a clean, visible Java error.",
        "steps": [
          "Start Tomcat: docker run -d --name tc -p 8080:8080 tomcat:10.1-jdk21. Open http://localhost:8080 and note the 404: the official image ships an empty webapps folder. Run docker exec tc ls webapps.dist to see where the default apps went.",
          "Deploy a WAR by file drop: curl -fLO https://tomcat.apache.org/tomcat-10.1-doc/appdev/sample/sample.war, then docker cp sample.war tc:/usr/local/tomcat/webapps/. Watch docker logs -f tc for the Deployment of web application archive line, then open http://localhost:8080/sample/.",
          "Create a deliberately leaky page. Write hog.jsp containing one scriptlet that gets a java.util.ArrayList from the application scope (creating and storing it if missing), adds new byte[50 * 1024 * 1024] to it on every request, and prints the total MB held. Use raw java.util.List types so no generics are needed. Remove the container with docker rm -f tc.",
          "Reproduce the bad setting: docker run -d --name tc -p 8080:8080 -m 1g --memory-swap 1g -e CATALINA_OPTS=-Xmx2g tomcat:10.1-jdk21. Copy the page in: docker exec tc mkdir -p webapps/hog, then docker cp hog.jsp tc:/usr/local/tomcat/webapps/hog/index.jsp. Confirm the heap ceiling is above the container limit: docker exec tc jcmd org.apache.catalina.startup.Bootstrap VM.flags and look at MaxHeapSize.",
          "Call the page in a loop: for i in $(seq 1 25); do curl -s localhost:8080/hog/; done. The container dies part way. Run docker inspect tc --format '{{.State.OOMKilled}} {{.State.ExitCode}}' and expect true 137, and note that docker logs tc shows no Java error at all.",
          "Fix it: docker rm -f tc and start again with -e CATALINA_OPTS=\"-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError\" and the same memory limits (70 rather than 75 leaves a little extra room in this small container). Copy the page in again, check MaxHeapSize with jcmd (about 700 MB), then rerun the loop.",
          "This time read docker logs tc: you should see java.lang.OutOfMemoryError: Java heap space followed by the JVM terminating, and docker inspect should report OOMKilled false with a non-137 exit code. Add --restart unless-stopped to show the platform bringing it back, and note in a sentence why the real fix is still the leak in the app."
        ],
        "check": "The sample app is reachable at /sample/; with -Xmx2g in a 1 GiB container the JVM is killed by the kernel (OOMKilled true, exit 137, nothing in the Java log); with MaxRAMPercentage=70 the heap ceiling sits below the limit and the failure is a logged OutOfMemoryError that exits cleanly instead."
      },
      "interview": [
        {
          "q": "Explain the main components of Tomcat and how a request finds its way to your code.",
          "a": "A Connector listens on a port, for example HTTP/1.1 on 8080, accepts the connection and hands the parsed request to the Engine, which is Catalina, the servlet container. The Engine picks a Host by the Host header, the Host picks a Context, which is one deployed app, by the first part of the URL path, and inside the app the servlet mappings pick the servlet or filter chain. All of that is declared in server.xml as Server, Service, Connector, Engine and Host elements, with per-app settings in context.xml. Valves along the way add things like access logging and trusting proxy headers."
        },
        {
          "q": "WAR on a shared Tomcat or a Spring Boot executable JAR: which would you choose and why?",
          "a": "For new services, especially in containers, an executable JAR with the embedded server: one process per service, the team controls the server version, failures are isolated, and it fits one container per service. A shared Tomcat saves memory and lets a central team patch the server, but all apps share a JVM, so one leak or a stuck thread pool hurts every neighbour, and upgrades need all apps ready at once. I would keep WARs where an existing estate and operating model depend on them, and migrate service by service, often by containerising Tomcat with a single WAR first."
        },
        {
          "q": "A Java pod keeps restarting with OOMKilled but the heap graphs look fine. What is going on?",
          "a": "OOMKilled means the whole process exceeded the container's memory limit, not that the heap filled up, which would be an OutOfMemoryError in the logs. The JVM's non-heap memory is the likely culprit: thread stacks, metaspace, code cache, direct buffers and GC overhead on top of a heap that was sized too close to the limit with a fixed -Xmx. I check the flags with jcmd VM.flags, compare process RSS to heap use, and use Native Memory Tracking if needed. The fix is usually MaxRAMPercentage around 70 to 75 and a realistic limit; if native memory keeps growing, look for a leak in direct buffers or a library."
        },
        {
          "q": "How do you deploy a new WAR to production Tomcat servers without downtime?",
          "a": "Behind a load balancer with at least two nodes, roll one node at a time: drain it from the pool, stop Tomcat, replace the WAR (pulled from Nexus by exact version), start, wait for the health check, add it back, and continue. Ansible with serial: 1 is a common tool for this. I avoid hot redeploys on a running JVM because they leak class loaders over time. On a single node, parallel deployment with versioned WAR names can switch new sessions to the new version. In containers, the same job is a rolling update of immutable images with readiness probes."
        },
        {
          "q": "TLS is terminated at NGINX in front of Tomcat. Users get redirected to http after logging in. Why?",
          "a": "Tomcat sees plain HTTP from NGINX, so when the app builds an absolute redirect URL it uses http and the internal host. The fix is to pass X-Forwarded-Proto, X-Forwarded-For and Host from NGINX and make Tomcat trust them from the proxy's addresses with the RemoteIpValve, or server.forward-headers-strategy in Spring Boot. That also fixes client IPs in access logs and request.isSecure. Only trust those headers from known proxy IPs, or clients can spoof them."
        }
      ],
      "quiz": [
        {
          "q": "A WAR built against javax.servlet fails to start on Tomcat 11. Why?",
          "options": [
            "Tomcat 11 no longer supports WAR files",
            "Tomcat 10 and later implement Jakarta EE, where the servlet API moved to jakarta.* package names",
            "The WAR must be renamed ROOT.war",
            "Tomcat 11 needs a full Jakarta EE server such as WildFly"
          ],
          "answer": 1,
          "why": "From Tomcat 10 the servlet API lives in jakarta.servlet, so classes compiled against javax.servlet cannot find their API. The app must be migrated (or converted with Tomcat's migration tool). WARs are still supported, the file name only sets the path, and Tomcat runs servlet apps without a full EE server."
        },
        {
          "q": "With no heap flags set, what maximum heap does a modern JVM choose inside a container with a 2 GiB memory limit?",
          "options": [
            "2 GiB",
            "About 1.5 GiB",
            "About 512 MiB, 25 percent of the limit",
            "It ignores the container and uses 25 percent of the host's memory"
          ],
          "answer": 2,
          "why": "Container-aware JVMs default MaxRAMPercentage to 25, so about 512 MiB. That is why teams raise it to around 75. Using the full limit would leave nothing for non-heap memory, and modern JVMs do read the cgroup limit rather than host memory."
        },
        {
          "q": "Which role does a Jenkins job need to deploy through /manager/text/deploy?",
          "options": [
            "manager-gui",
            "admin-gui",
            "manager-jmx",
            "manager-script"
          ],
          "answer": 3,
          "why": "The text interface used by scripts requires manager-script. manager-gui is for the HTML pages, admin-gui is the host manager, and manager-jmx is the JMX proxy. Keep script and GUI roles on different users."
        },
        {
          "q": "Where should JVM options for a standalone Tomcat normally be set?",
          "options": [
            "In CATALINA_OPTS inside bin/setenv.sh",
            "Directly in catalina.sh",
            "In conf/server.xml",
            "In the WAR's web.xml"
          ],
          "answer": 0,
          "why": "catalina.sh reads setenv.sh if it exists, so your settings survive Tomcat upgrades; CATALINA_OPTS applies only to starting the server. Editing catalina.sh is overwritten on upgrade, and server.xml and web.xml do not hold JVM flags."
        }
      ]
    },
    {
      "id": "classic-enterprise-pipeline",
      "title": "The classic enterprise Java pipeline, end to end",
      "mins": 160,
      "summary": "Put the module together into the pipeline that thousands of enterprises run every day: Git, Jenkins, a Maven build with unit tests, a SonarQube quality gate, dependency and image scanning, publishing to Nexus, a Docker image and a deploy to Tomcat or Kubernetes. You will handle versioning, promotion and rollback, the three-tier application shape with MySQL, database migrations with Flyway or Liquibase, and how the same pipeline maps onto GitHub Actions.",
      "sections": [
        {
          "h": "The shape of the pipeline and why each stage exists",
          "p": [
            "Interviewers at banks, telecoms and retailers often ask you to draw this pipeline, because it is what their teams run. A push to Git triggers Jenkins through a webhook. Jenkins checks out the commit, stamps a version, runs the Maven build with unit tests, sends the code to SonarQube and waits for the quality gate, scans dependencies with Trivy or OWASP Dependency-Check, publishes the JAR or WAR to Nexus, builds and pushes a Docker image, and deploys to a dev environment. Later stages promote the same artifact to test, staging and production with approvals.",
            "Each stage exists to stop a specific kind of problem as early and cheaply as possible. Compilation and unit tests catch broken code in minutes. The quality gate stops new bugs, untested code and duplicated logic from piling up. Dependency and image scans stop known-vulnerable libraries and base images. Publishing to Nexus creates the single, immutable artifact that everything after it uses. Deploy stages prove that artifact works in an environment that looks more and more like production.",
            "This lesson does not repeat the tool deep dives. The jenkins-pipelines lesson in Enterprise CI/CD and configuration covers Jenkins architecture, shared libraries and agents, and the quality-gates-sonarqube lesson covers SonarQube rules, new-code gates and pull request decoration. Here the focus is how the pieces connect, and what can go wrong at the joins."
          ],
          "list": [
            "Git: trunk or short-lived branches, a webhook to Jenkins, protected main.",
            "Jenkins: Jenkinsfile in the repo, agents with JDK and Maven, credentials from the Jenkins store or Vault.",
            "Maven: clean verify with unit tests and coverage (JaCoCo), version set by CI.",
            "SonarQube: analysis plus waitForQualityGate that fails the build on a red gate.",
            "Trivy or OWASP Dependency-Check: fail on high and critical findings with a reviewed ignore file.",
            "Nexus: mvn deploy to releases on main, snapshots elsewhere; Docker image to a hosted registry.",
            "Deploy: manager API or Ansible to Tomcat VMs, or Helm or Argo CD to Kubernetes."
          ]
        },
        {
          "h": "Versioning: let CI own the number",
          "p": [
            "Developers commit a SNAPSHOT version in the pom, but every build that might be deployed needs a unique release version. The simplest reliable scheme is that CI sets it: major and minor from the pom or a tag, patch from the build number or a commit-derived counter, for example 1.4.57. Run mvn versions:set -DnewVersion=1.4.57 at the start of the build (or use Maven's CI-friendly revision property and pass -Drevision=1.4.57), then tag the Git commit with the same number so any artifact can be traced back to its source.",
            "The maven-release-plugin is the older approach: it edits the pom, commits, tags, builds and bumps to the next snapshot. It works, but it makes CI push commits back to the repository, which fights with branch protection and creates noisy history. Most teams moving to continuous delivery prefer CI-owned versions and Git tags.",
            "Use the same version everywhere: the JAR in Nexus, the Docker image tag, the Helm chart appVersion, the deployment record and the Git tag. When someone asks what is in production, one number answers it. Also add the commit hash as an image label and in the app's info endpoint, because version numbers can be reused by mistake and hashes cannot."
          ]
        },
        {
          "h": "The Jenkinsfile",
          "p": [
            "The pipeline below is the classic shape in declarative syntax. Credentials come from the Jenkins credential store and reach Maven only as environment variables that a committed ci-settings.xml reads, so no password lives in the repo. The SonarQube stage uses withSonarQubeEnv to inject the server URL and token, and waitForQualityGate blocks until SonarQube calls Jenkins back through its webhook. The publish and deploy stages run only on main.",
            "Notice the order: everything that can fail cheaply happens before anything is published. A build that fails the gate or the scan never reaches Nexus, so the release repository only ever contains artifacts that passed. The deploy stage pulls the exact version from Nexus rather than using the workspace file, which proves the published artifact is deployable."
          ],
          "code": {
            "lang": "groovy",
            "src": [
              "pipeline {",
              "  agent { label 'maven' }",
              "  options { timeout(time: 45, unit: 'MINUTES'); buildDiscarder(logRotator(numToKeepStr: '30')) }",
              "  environment {",
              "    VERSION = \"1.4.${env.BUILD_NUMBER}\"",
              "    NEXUS   = credentials('nexus-deployer')   // sets NEXUS_USR and NEXUS_PSW",
              "    MVN     = 'mvn -B -ntp -s ci-settings.xml'",
              "  }",
              "  stages {",
              "    stage('Version') { steps { sh '$MVN versions:set -DnewVersion=$VERSION -DgenerateBackupPoms=false' } }",
              "    stage('Build and test') {",
              "      steps { sh '$MVN clean verify' }",
              "      post { always { junit 'target/surefire-reports/*.xml' } }",
              "    }",
              "    stage('SonarQube') { steps { withSonarQubeEnv('sonar') { sh '$MVN sonar:sonar' } } }",
              "    stage('Quality gate') {",
              "      steps { timeout(time: 10, unit: 'MINUTES') { waitForQualityGate abortPipeline: true } }",
              "    }",
              "    stage('Dependency scan') {",
              "      steps { sh 'trivy fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 .' }",
              "    }",
              "    stage('Publish to Nexus') {",
              "      when { branch 'main' }",
              "      steps { sh '$MVN deploy -DskipTests' }   // same workspace, same version",
              "    }",
              "    stage('Deploy to dev Tomcat') {",
              "      when { branch 'main' }",
              "      steps {",
              "        withCredentials([usernamePassword(credentialsId: 'tomcat-deployer',",
              "            usernameVariable: 'TC_USER', passwordVariable: 'TC_PASS')]) {",
              "          sh '''",
              "            curl -fsS -o app.war -u \"$NEXUS_USR:$NEXUS_PSW\" \\",
              "              \"$NEXUS_URL/repository/maven-releases/com/example/orders/$VERSION/orders-$VERSION.war\"",
              "            curl -fsS -u \"$TC_USER:$TC_PASS\" -T app.war \\",
              "              \"$TOMCAT_URL/manager/text/deploy?path=/orders&update=true\"",
              "          '''",
              "        }",
              "      }",
              "    }",
              "  }",
              "  post { success { sh 'git tag v$VERSION && git push origin v$VERSION || true' } }",
              "}"
            ]
          }
        },
        {
          "h": "Gates that fail the build, and where scanners fit",
          "p": [
            "The SonarQube quality gate should judge new code: coverage on changed lines, no new bugs or vulnerabilities, a limit on duplication. Judging the whole legacy codebase on day one blocks every team and gets the gate switched off. The analysis runs after the tests so the JaCoCo coverage report exists; Maven runs the scan with mvn sonar:sonar, other stacks use the sonar-scanner CLI. If waitForQualityGate hangs, the usual cause is a missing or wrong webhook from SonarQube back to Jenkins.",
            "Dependency scanning finds known CVEs in libraries. Trivy is fast, scans the filesystem (it reads pom.xml and lockfiles), the built image and IaC with one tool, and keeps its own database. OWASP Dependency-Check is the long-standing Java choice and integrates as a Maven or Jenkins plugin; it now needs an NVD API key and a cached database to avoid slow and rate-limited updates. Whichever you use, fail on high and critical findings that have a fix available, record accepted risks in an ignore file with an expiry and a reason, and scan the final Docker image as well, because the base image brings its own packages.",
            "Keep gates fast and honest. If the full scan takes too long, run it in parallel with the Sonar stage. Do not let teams skip gates with a parameter on main; let them request a time-boxed exception that is reviewed. Pin the scanner versions and their CI actions or plugins, because security tools are themselves part of your supply chain and have been targeted by attackers."
          ]
        },
        {
          "h": "Deploy targets, the three-tier shape and database migrations",
          "p": [
            "Classic deploy target: Tomcat on VMs behind a load balancer. The pipeline either calls the manager API, as in the Jenkinsfile, or, better at scale, runs an Ansible playbook that drains one node, pulls the WAR from Nexus by version, restarts Tomcat, checks health and moves on. Modern target: the same build also produces a Docker image (Tomcat plus the WAR, or a Spring Boot JAR on a JRE), pushes it to a hosted Docker repository in Nexus, and the deploy updates the image tag in a Helm values file that Argo CD syncs to Kubernetes.",
            "Most of these apps have the three-tier shape. The web tier is a load balancer and often NGINX or Apache httpd serving static content and proxying. The app tier is several stateless Tomcat or Spring Boot instances; sessions either stick to one node or, better, live in Redis or the database so any node can serve any user. The data tier is a relational database, very often MySQL or PostgreSQL, with a primary, replicas and tested backups. The pipeline deploys the app tier often, the web tier rarely, and changes the data tier only through migrations.",
            "Database schema changes ship as versioned migrations in the repo, applied by Flyway or Liquibase. Flyway uses ordered SQL files (V1__create_orders.sql, V2__add_status.sql) and records each applied file and its checksum in a history table; editing an applied file fails validation on the next run, by design. Liquibase uses changelogs (XML, YAML or SQL) with changesets that can declare rollback steps. Run migrations either at app start (Spring Boot runs Flyway automatically) or as a separate pipeline step before the deploy, which is easier to observe and to lock so two instances do not race.",
            "The rule that makes rollbacks possible is expand and contract. Make every migration backward compatible with the previous app version: add a nullable column, backfill, deploy code that uses it, and only in a later release drop the old column. Then rolling back the app is just redeploying the previous artifact, while the database rolls forward only."
          ],
          "code": {
            "lang": "sql",
            "src": [
              "-- src/main/resources/db/migration/V7__add_order_status.sql  (expand)",
              "ALTER TABLE orders ADD COLUMN status VARCHAR(20) NULL;",
              "UPDATE orders SET status = 'NEW' WHERE status IS NULL;",
              "",
              "-- V9__require_order_status.sql  (contract, two releases later)",
              "ALTER TABLE orders MODIFY status VARCHAR(20) NOT NULL;",
              "",
              "-- run as a separate pipeline step, before the app deploy:",
              "-- flyway -url=jdbc:mysql://db:3306/orders -user=$DB_USER -password=$DB_PASS migrate"
            ]
          }
        },
        {
          "h": "Promotion and rollback",
          "p": [
            "After dev, the same version is promoted rather than rebuilt. A promotion job takes a version number as input, checks that it passed the earlier stages (a record in Nexus metadata, a Jenkins build, or a deployment database), copies it to the next repository if you separate them by stage, and deploys it to the next environment. Production promotion usually needs an approval (a Jenkins input step limited to a release group, or a change ticket check) and runs in a change window in more traditional companies.",
            "Rollback is deploying the previous good version, which is only possible because Nexus keeps every release and the database changes were backward compatible. Make it a first-class pipeline job with the version as a parameter, not a manual procedure, and practise it. Keep a record of what was deployed where and when, so the previous version is one lookup away. For Kubernetes, helm rollback or reverting the image tag in Git (Argo CD then syncs) gives the same result.",
            "Know the failure modes at the joins: a deploy that pulled a snapshot instead of a release, a second build of the same version that overwrote nothing because Nexus refused it (good) but left the pipeline red, a migration that locked a large table during business hours, a quality gate webhook that silently timed out. Each of these is a common interview follow-up."
          ]
        },
        {
          "h": "The same pipeline on GitHub Actions",
          "p": [
            "Many companies are moving this pipeline from Jenkins to GitHub Actions or GitLab CI, and the concepts map almost one to one. Stages become jobs or steps; the Maven tool and cache come from actions/setup-java, which can also write a settings.xml with server credentials from secrets; withSonarQubeEnv becomes SONAR_HOST_URL and SONAR_TOKEN with sonar.qualitygate.wait so the scan step itself fails on a red gate; the Jenkins input step becomes a GitHub environment with required reviewers; and cloud credentials come from OIDC rather than stored keys.",
            "What does not change: Nexus as the artifact store, CI-owned versions, gates before publish, promote not rebuild, and migrations that roll forward. On-premises Tomcat servers need a self-hosted runner inside the network, or the workflow only publishes and an internal tool such as Ansible or Argo CD does the deploy, which is often the cleaner split."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "jobs:",
              "  build:",
              "    runs-on: ubuntu-latest",
              "    steps:",
              "      - uses: actions/checkout@v4",
              "      - uses: actions/setup-java@v4",
              "        with:",
              "          distribution: temurin",
              "          java-version: \"21\"",
              "          cache: maven",
              "          server-id: nexus-releases          # written into settings.xml",
              "          server-username: NEXUS_USER        # names of env vars below",
              "          server-password: NEXUS_PASS",
              "      - run: mvn -B -ntp versions:set -DnewVersion=1.4.${{ github.run_number }}",
              "      - run: mvn -B -ntp clean verify sonar:sonar -Dsonar.qualitygate.wait=true",
              "        env:",
              "          SONAR_HOST_URL: ${{ vars.SONAR_HOST_URL }}",
              "          SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}",
              "      - run: mvn -B -ntp deploy -DskipTests",
              "        if: github.ref == 'refs/heads/main'",
              "        env:",
              "          NEXUS_USER: ${{ secrets.NEXUS_USER }}",
              "          NEXUS_PASS: ${{ secrets.NEXUS_PASS }}"
            ]
          }
        }
      ],
      "cheats": [
        [
          "mvn versions:set -DnewVersion=X -DgenerateBackupPoms=false",
          "CI stamps the release version before building"
        ],
        [
          "-Drevision=X with version ${revision}",
          "Maven CI-friendly versions without editing the pom"
        ],
        [
          "withSonarQubeEnv('sonar') + waitForQualityGate abortPipeline: true",
          "Run analysis, then fail the build on a red gate (needs the Sonar webhook to Jenkins)"
        ],
        [
          "-Dsonar.qualitygate.wait=true",
          "Make the scanner step itself wait for and enforce the gate"
        ],
        [
          "trivy fs --severity HIGH,CRITICAL --exit-code 1 .",
          "Fail on serious known CVEs in dependencies"
        ],
        [
          "mvn deploy -DskipTests",
          "Publish the already-tested build to Nexus"
        ],
        [
          "/manager/text/deploy?path=/app&update=true",
          "Replace a running app on Tomcat from CI"
        ],
        [
          "V7__add_status.sql / flyway migrate",
          "Versioned migration file / apply pending migrations"
        ],
        [
          "Expand and contract",
          "Backward-compatible schema changes so the app can roll back"
        ],
        [
          "Promote, do not rebuild",
          "Deploy the same version from Nexus to each environment"
        ]
      ],
      "lab": {
        "goal": "Run Jenkins, SonarQube Community Build, Nexus and Tomcat with Docker Compose on your laptop, and drive a small WAR through a Jenkinsfile that builds, runs the quality gate, publishes a release to Nexus and deploys it to Tomcat. Plan for about 8 GB of memory for Docker.",
        "steps": [
          "Create a lab folder with three small Dockerfiles. jenkins/Dockerfile: FROM jenkins/jenkins:lts-jdk21, USER root, apt-get install -y maven, install Trivy with its official install script into /usr/local/bin, then RUN jenkins-plugin-cli --plugins workflow-aggregator git sonar credentials-binding junit, and USER jenkins. tomcat/Dockerfile: FROM tomcat:10.1-jdk21, copy webapps.dist/manager into webapps, overwrite webapps/manager/META-INF/context.xml with a Context element that has no RemoteAddrValve (lab only), and copy a tomcat-users.xml defining a deployer user with the manager-script role.",
          "Write compose.yaml with four services on one network: jenkins (build ./jenkins, port 8080, volume for /var/jenkins_home), sonarqube (image sonarqube:community, port 9000), nexus (image sonatype/nexus3, port 8081, volume for /nexus-data) and tomcat (build ./tomcat, host port 8088 to container 8080). Run docker compose up -d --build and wait for all four UIs to load.",
          "Set up the tools: in Nexus change the admin password and create a ci-deployer user as in the artifact-repositories lab. In SonarQube log in as admin, change the password, create a token, and add a webhook to http://jenkins:8080/sonarqube-webhook/. In Jenkins finish the setup wizard, add credentials nexus-deployer and tomcat-deployer (username and password) and a secret text sonar-token, then under System add a SonarQube server named sonar with URL http://sonarqube:9000 and that token. Set global environment variables NEXUS_URL=http://nexus:8081 and TOMCAT_URL=http://tomcat:8080.",
          "Create the app in a Git repo Jenkins can reach (a public GitHub repo is simplest): generate it with mvn archetype:generate -DarchetypeArtifactId=maven-archetype-webapp -DgroupId=com.example -DartifactId=orders, set the finalName to orders, add distributionManagement pointing at http://nexus:8081/repository/maven-releases/ and maven-snapshots, and commit a ci-settings.xml with a mirror to maven-public and servers reading ${env.NEXUS_USR} and ${env.NEXUS_PSW}.",
          "Add the Jenkinsfile from this lesson, changing agent to any and removing the git tag post step. Create a Multibranch Pipeline job for the repo and run it. Watch each stage: versions:set, verify with tests, the Sonar analysis, the gate waiting for the webhook, the Trivy scan, mvn deploy to maven-releases, and the curl deploy to Tomcat.",
          "Open http://localhost:8088/orders/ and see the archetype's Hello World page. In Nexus browse maven-releases and find orders/1.4.N with its WAR, pom and checksums. In SonarQube open the project and see the gate result.",
          "Prove the gates: add a dependency with a famous known vulnerability, such as org.apache.logging.log4j:log4j-core version 2.14.1 (Log4Shell), and push. The Trivy stage should fail, nothing new should appear in Nexus, and Tomcat keeps the previous version. Revert, push again, and use the previous build number to show that redeploying an older version from Nexus is your rollback."
        ],
        "check": "A green run shows every stage passing, maven-releases contains exactly one WAR per successful build number, /orders/ is served by Tomcat, SonarQube shows a passed gate for the same analysis, and a build with a known-vulnerable dependency stops before publishing so nothing reaches Nexus or Tomcat."
      },
      "interview": [
        {
          "q": "Draw the CI/CD pipeline for a Java web application at your last company, and explain each stage.",
          "a": "A push triggers Jenkins through a webhook. Jenkins sets a release version from the build number, runs mvn clean verify for compile, unit tests and coverage, then runs SonarQube analysis and waits for the quality gate. Next a Trivy or Dependency-Check scan fails on high and critical CVEs. Only then does mvn deploy publish the artifact to Nexus, and we build and push an image tagged with the same version. Dev deploys automatically, by the Tomcat manager API or Ansible on VMs, or a Helm values change on Kubernetes. Test and production get the same version promoted with approvals, and rollback is redeploying the previous version from Nexus."
        },
        {
          "q": "Why publish to Nexus at all if you are going to build a Docker image anyway?",
          "a": "Several reasons. Other services and teams may depend on the library parts of the build as Maven artifacts. Environments that are still VMs with Tomcat deploy the WAR, not an image. Nexus gives us an immutable, versioned record with checksums that audit and rollback rely on. And building the image from the published artifact, rather than from the workspace, proves the published file is the one that runs. If a service is purely containerised and nothing consumes its JAR, publishing only the image to a registry is a reasonable simplification."
        },
        {
          "q": "How do you roll back a release that included a database migration?",
          "a": "You plan for it before the release by making migrations expand-and-contract: each migration is backward compatible with the previous app version, so the old code still works with the new schema. Rolling back is then just redeploying the previous artifact from Nexus, and the database stays where it is. Destructive changes such as dropping a column ship in a later release, once nothing uses the old shape. Flyway undo scripts or Liquibase rollback blocks exist, but on real production data, rolling the schema back is risky, so the default is fix forward for the database and roll back for the app."
        },
        {
          "q": "waitForQualityGate in Jenkins hangs until it times out. What do you check?",
          "a": "waitForQualityGate waits for SonarQube to call Jenkins back, so first I check the SonarQube webhook: it must point to the Jenkins URL ending in /sonarqube-webhook/, be reachable from the SonarQube server through firewalls and proxies, and appear in the webhook delivery history with a 200. Then I check that the analysis task actually finished in SonarQube's background tasks, and that the Jenkins server configured in withSonarQubeEnv matches the one that ran the analysis. Always wrap the step in a timeout so a lost webhook fails the build instead of holding an executor forever."
        },
        {
          "q": "How would you move this Jenkins pipeline to GitHub Actions?",
          "a": "Stage by stage, keeping the design. setup-java gives the JDK, the Maven cache and a generated settings.xml with Nexus credentials from secrets. The Sonar step runs with sonar.qualitygate.wait so it fails on a red gate. Trivy runs as a step, pinned by commit SHA. Publishing stays mvn deploy to Nexus, image push stays the same, and production approval moves to an environment with required reviewers. On-prem deploys need a self-hosted runner in the network, or I keep deploys in Ansible or Argo CD and let Actions only publish. I would migrate one service first, run both pipelines in parallel until results match, then template it as a reusable workflow."
        }
      ],
      "quiz": [
        {
          "q": "Why does the Publish to Nexus stage come after the quality gate and the dependency scan?",
          "options": [
            "Nexus rejects artifacts that have not been scanned",
            "So only artifacts that passed every gate ever reach the release repository",
            "Because mvn deploy cannot run before sonar:sonar",
            "To make the pipeline run faster"
          ],
          "answer": 1,
          "why": "Ordering cheap checks before publishing means a failed gate leaves nothing behind in Nexus. Nexus does not enforce this itself, Maven has no such dependency between goals, and the order is about safety, not speed."
        },
        {
          "q": "A Flyway migration that was already applied in production is edited and committed. What happens at the next deploy?",
          "options": [
            "Flyway applies the edited SQL again",
            "Flyway silently ignores the change",
            "Flyway creates a new version automatically",
            "Flyway validation fails because the checksum no longer matches the history table"
          ],
          "answer": 3,
          "why": "Flyway stores a checksum of each applied migration and validates them on startup, so changing an applied file stops the deploy. It never re-applies or renumbers migrations. The correct change is a new migration file."
        },
        {
          "q": "Which approach makes app rollback safe when releases include schema changes?",
          "options": [
            "Expand and contract: every migration stays compatible with the previous app version",
            "Restore the database from last night's backup on each rollback",
            "Never change the schema",
            "Run migrations only after the app has been rolled back"
          ],
          "answer": 0,
          "why": "Backward-compatible migrations let you redeploy the previous artifact without touching the database. Restoring backups loses data written since, freezing the schema is unrealistic, and the timing of migrations does not fix incompatibility."
        },
        {
          "q": "In GitHub Actions, what replaces the Jenkins input step used to approve production deploys?",
          "options": [
            "A workflow_dispatch input",
            "A job that targets an environment with required reviewers",
            "A branch protection rule",
            "A CODEOWNERS file"
          ],
          "answer": 1,
          "why": "Environments with required reviewers pause the job until an authorised person approves, and are recorded in the run. workflow_dispatch inputs only pass parameters, and branch protection and CODEOWNERS govern merges, not deploys."
        }
      ]
    }
  ]
});
