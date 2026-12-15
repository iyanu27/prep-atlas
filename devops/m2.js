window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  id: "m2",
  order: 2,
  title: "Build and ship",
  blurb: "Package software into small, secure container images, put a proper reverse proxy in front of it, automate the path from commit to production, and release changes without betting the business on each deploy.",
  lessons: [
    {
      id: "docker-containers",
      title: "Containers and Docker",
      mins: 120,
      summary: "Understand what a container really is at the kernel level, and write multi-stage Dockerfiles that produce small, fast-building, non-root images. You will run multi-service stacks with docker compose, push to a registry, and scan images for vulnerabilities before they ship.",
      sections: [
        {
          h: "A container is a process with fences, not a small VM",
          p: [
            "A container is an ordinary Linux process that the kernel isolates with namespaces and limits with cgroups. Namespaces control what the process can see: its own PID tree, network stack, mount table, hostname (UTS), IPC and user IDs. Cgroups control what it can use: CPU shares and quotas, memory limits, PIDs and block I/O.",
            "There is no guest kernel. Every container on a host shares the host kernel, which is why containers start in milliseconds and why a kernel exploit is a container escape. A VM virtualises hardware and boots its own kernel, so it gives stronger isolation at a higher cost.",
            "The runtime stack is layered. Docker CLI talks to dockerd, which uses containerd to manage images and lifecycles, which calls runc to create the namespaces and cgroups. Kubernetes talks to containerd (or CRI-O) directly through the CRI, which is why 'Docker removed from Kubernetes' did not break Docker-built images: they are standard OCI images."
          ],
          list: [
            "PID namespace: the app is PID 1 inside, so it must handle SIGTERM and reap zombies (or use --init / tini).",
            "Memory cgroup: exceed the limit and the kernel OOM-kills the process (exit code 137).",
            "CPU quota: exceeding it throttles the process; it is not killed, it just gets slow."
          ]
        },
        {
          h: "Images are stacks of read-only layers",
          p: [
            "An image is an ordered list of content-addressed layers plus a JSON config (entrypoint, env, user, exposed ports). Each filesystem-changing Dockerfile instruction (RUN, COPY, ADD) creates a layer. At runtime an overlay filesystem stacks the layers and adds a thin writable layer on top for the container.",
            "Layers are cached and shared. If a layer's instruction and inputs are unchanged, BuildKit reuses it. Once one layer changes, every layer after it rebuilds. So order instructions from least to most frequently changing: base image, system packages, dependency manifests, dependency install, then source code.",
            "Deleting a file in a later layer does not shrink the image. The bytes still live in the earlier layer. Clean up in the same RUN that created the mess, or better, use a multi-stage build so the mess never reaches the final image.",
            "Tags are mutable pointers; digests (sha256:...) are immutable. Pin base images by digest in production so a rebuilt tag upstream cannot silently change what you ship."
          ]
        },
        {
          h: "Multi-stage builds: build fat, ship thin",
          p: [
            "A multi-stage Dockerfile uses one stage with compilers and dev dependencies to build, then copies only the output into a minimal runtime stage. The final image has no compiler, no package manager cache and no source code. That cuts size, speeds pulls and removes attack surface.",
            "BuildKit is the default builder. It runs independent stages in parallel, skips stages the target does not need, and supports cache mounts so package downloads survive between builds without bloating layers. It also supports build secrets that never land in a layer."
          ],
          code: {
            lang: "dockerfile",
            src: [
              "# syntax=docker/dockerfile:1",
              "FROM golang:1.23 AS build",
              "WORKDIR /src",
              "# Copy dependency manifests first so this layer caches well",
              "COPY go.mod go.sum ./",
              "RUN --mount=type=cache,target=/go/pkg/mod go mod download",
              "COPY . .",
              "RUN --mount=type=cache,target=/root/.cache/go-build \\",
              "    CGO_ENABLED=0 go build -ldflags='-s -w' -o /out/app ./cmd/app",
              "",
              "# Runtime: distroless, no shell, runs as non-root (uid 65532)",
              "FROM gcr.io/distroless/static-debian12:nonroot",
              "COPY --from=build /out/app /app",
              "USER nonroot:nonroot",
              "EXPOSE 8080",
              "ENTRYPOINT [\"/app\"]"
            ]
          }
        },
        {
          h: "Small and secure images are a habit, not a tool",
          p: [
            "Pick the smallest base that runs your app: distroless or scratch for static binaries, slim Debian variants for interpreted languages, Alpine only if you have tested musl compatibility. Fewer packages means fewer CVEs to triage.",
            "Run as a non-root user. If an attacker breaks your app, root inside the container is one kernel bug away from root on the node. Add a USER instruction, make the app listen on a port above 1024, and in Kubernetes enforce runAsNonRoot and a read-only root filesystem.",
            "Never bake secrets into images. Anything in a layer is readable by anyone who can pull the image, even if a later layer deletes it. Use BuildKit secret mounts for build-time credentials and inject runtime secrets via environment or mounted files from a secret manager."
          ],
          list: [
            ".dockerignore keeps .git, node_modules, local .env files and build output out of the build context. Smaller context, faster builds, no leaked secrets.",
            "Use exec-form ENTRYPOINT [\"/app\"] so your process is PID 1 and receives signals directly. Shell form wraps it in /bin/sh, which swallows SIGTERM.",
            "Prefer COPY over ADD. ADD silently extracts archives and fetches URLs, which surprises people.",
            "Add a HEALTHCHECK for compose use, but rely on Kubernetes probes in clusters (Kubernetes ignores HEALTHCHECK)."
          ]
        },
        {
          h: "docker compose for local multi-service stacks",
          p: [
            "Compose v2 is a Docker CLI plugin invoked as 'docker compose' (with a space). The old docker-compose Python binary is retired, and the top-level 'version:' key in compose files is obsolete. A compose file describes services, networks and volumes so a developer can bring up the app, its database and its cache with one command.",
            "Services on the same compose network reach each other by service name through Docker's embedded DNS. depends_on with condition: service_healthy waits for a dependency's healthcheck to pass, which fixes the classic 'app starts before Postgres is ready' race. Compose is for dev and small single-host setups; it is not an orchestrator."
          ],
          code: {
            lang: "yaml",
            src: [
              "services:",
              "  api:",
              "    build: .",
              "    ports: [\"8080:8080\"]",
              "    environment:",
              "      DATABASE_URL: postgres://app:app@db:5432/app",
              "    depends_on:",
              "      db:",
              "        condition: service_healthy",
              "  db:",
              "    image: postgres:16",
              "    environment:",
              "      POSTGRES_USER: app",
              "      POSTGRES_PASSWORD: app",
              "    volumes: [\"pgdata:/var/lib/postgresql/data\"]",
              "    healthcheck:",
              "      test: [\"CMD-SHELL\", \"pg_isready -U app\"]",
              "      interval: 5s",
              "      retries: 10",
              "volumes:",
              "  pgdata: {}"
            ]
          }
        },
        {
          h: "Registries, tagging and scanning",
          p: [
            "A registry stores images by repository, tag and digest. Common choices are Docker Hub, GitHub Container Registry (ghcr.io), Amazon ECR, Google Artifact Registry and Azure Container Registry. Use your cloud's registry for production so pulls stay inside the network and access is governed by IAM.",
            "Tag images with something traceable, usually the git commit SHA, plus a semantic version for releases. Avoid deploying 'latest': it is mutable, so you cannot tell what is running or roll back reliably. Deploy by digest when you can. Turn on tag immutability in ECR or similar so a tag cannot be overwritten.",
            "Scan images in CI with Trivy, Grype or the registry's built-in scanner, and fail the build on fixable critical or high CVEs. Generate an SBOM (Syft, docker buildx --sbom) and sign images with cosign so the cluster can verify provenance at admission time."
          ]
        }
      ],
      cheats: [
        ["docker build -t app:$(git rev-parse --short HEAD) .", "Build an image tagged with the current commit"],
        ["docker buildx build --platform linux/amd64,linux/arm64 --push -t REPO:TAG .", "Multi-arch build and push in one step"],
        ["docker history IMAGE", "Show layers and their sizes, to find what bloats an image"],
        ["docker run --rm -it --user 1000 --read-only IMAGE", "Run as non-root with a read-only root filesystem"],
        ["docker exec -it CONTAINER sh", "Open a shell inside a running container (not possible on distroless)"],
        ["docker logs -f --tail 100 CONTAINER", "Follow the last 100 log lines"],
        ["docker inspect CONTAINER", "Full JSON config: mounts, env, network, restart count, exit code"],
        ["docker compose up -d --build", "Rebuild and start all services in the background"],
        ["docker compose down -v", "Stop the stack and delete its named volumes"],
        ["docker system prune -af", "Remove all unused images, containers, networks and build cache"],
        ["trivy image --severity HIGH,CRITICAL --exit-code 1 IMAGE", "Fail if high or critical CVEs are found"],
        ["Exit code 137", "Killed by SIGKILL, usually the OOM killer hitting the memory limit"]
      ],
      lab: {
        goal: "Take a small web app, containerise it with a naive Dockerfile, then rewrite it as a multi-stage, non-root image, measure the size and CVE difference, and run it with a Postgres dependency in compose.",
        steps: [
          "Write a tiny HTTP server in Go, Node or Python and a naive single-stage Dockerfile FROM a full language image. Build it: docker build -t demo:naive .",
          "Record size and vulnerabilities: docker images demo and trivy image demo:naive.",
          "Rewrite as a multi-stage build with a distroless or slim runtime stage, a USER instruction and a .dockerignore. Build demo:slim and compare size and trivy results.",
          "Change one source line and rebuild. Confirm with the build output that the dependency install layer was CACHED.",
          "Verify the user: docker run --rm --entrypoint id demo:slim fails on distroless, so instead run docker inspect demo:slim --format '{{.Config.User}}'.",
          "Add a compose.yaml with the app and postgres:16 using a healthcheck and depends_on condition: service_healthy. Run docker compose up -d --build.",
          "Push to GitHub Container Registry: docker login ghcr.io, tag as ghcr.io/YOUR_USER/demo:SHA and docker push."
        ],
        check: "The slim image is a fraction of the naive one, shows far fewer CVEs, reports a non-root user, rebuilds in seconds after a code change, and the compose stack starts the app only after Postgres reports healthy."
      },
      interview: [
        {
          q: "What is the difference between a container and a virtual machine?",
          a: "A container is a host process isolated with kernel namespaces and limited with cgroups; it shares the host kernel. A VM runs its own kernel on virtualised hardware via a hypervisor. Containers start faster, pack more densely and use less memory, but isolation is weaker because a kernel vulnerability affects every container on the host. For untrusted multi-tenant workloads teams add sandboxing like gVisor or Firecracker microVMs, which trade some performance for a stronger boundary."
        },
        {
          q: "How do you make a Docker image smaller and more secure?",
          a: "Use a multi-stage build so compilers and dev dependencies stay in the build stage, and ship only the artifact on a minimal base such as distroless or slim. Order layers so dependencies cache separately from source, and clean up within the same RUN. Run as a non-root user, use a .dockerignore, and never put secrets in layers; use BuildKit secret mounts instead. Pin base images by digest, scan in CI with Trivy and fail on fixable criticals, and rebuild regularly to pick up base image patches."
        },
        {
          q: "A container keeps restarting with exit code 137. What do you check?",
          a: "137 means the process got SIGKILL, most often from the OOM killer when it exceeded its memory limit. I check docker inspect for OOMKilled true, or in Kubernetes kubectl describe pod for reason OOMKilled. Then I look at actual memory usage versus the limit and whether the runtime knows about the limit; older JVMs and some Node settings size heaps from host memory, not the cgroup. The fix is to right-size the limit, tune the runtime heap, or find the leak. If it is not OOM, 137 can also come from a failed liveness probe or a stop timeout followed by a kill."
        },
        {
          q: "Why should the app be PID 1 and what goes wrong if it is not?",
          a: "Docker sends SIGTERM to PID 1 on stop, waits for the grace period, then sends SIGKILL. If you use shell-form CMD, /bin/sh is PID 1 and usually does not forward signals, so the app never gets a chance to drain connections and is hard-killed. PID 1 also has to reap orphaned child processes, or they pile up as zombies. Use exec-form ENTRYPOINT, handle SIGTERM in the app, and add a tiny init such as tini or docker run --init if the app spawns children."
        },
        {
          q: "Why is deploying the latest tag a bad idea?",
          a: "latest is just a mutable tag, not a version. Two nodes can pull different images under the same tag, you cannot tell from the manifest what is actually running, and rollback has nothing stable to point at. Kubernetes also defaults imagePullPolicy to Always for latest, adding pull load. Tag with the commit SHA or a semver, enable tag immutability, and ideally deploy by digest."
        }
      ],
      quiz: [
        {
          q: "Which kernel feature limits how much memory a container can use?",
          options: ["Namespaces", "cgroups", "seccomp", "OverlayFS"],
          answer: 1,
          why: "cgroups enforce resource limits like memory and CPU. Namespaces control visibility, seccomp filters syscalls, and OverlayFS stacks image layers."
        },
        {
          q: "You add 'RUN rm -rf /var/cache/apt' as a separate instruction after installing packages. What happens to image size?",
          options: ["It shrinks by the cache size", "It shrinks only with BuildKit", "It does not shrink, because the bytes remain in the earlier layer", "The build fails"],
          answer: 2,
          why: "Layers are immutable and additive. A later deletion only hides the files; the earlier layer still carries the bytes. Clean up in the same RUN or use multi-stage builds."
        },
        {
          q: "Which Dockerfile ordering gives the best cache reuse for a Node app?",
          options: ["COPY package*.json, RUN npm ci, then COPY . .", "COPY . ., then RUN npm ci", "RUN npm ci, then COPY . .", "Order does not matter with BuildKit"],
          answer: 0,
          why: "Copying only the manifests first means the dependency install layer is reused until dependencies change. Copying all source first invalidates the install on every code change."
        },
        {
          q: "What is the correct way to start a compose project with Compose v2?",
          options: ["docker-compose up", "compose up", "docker stack up", "docker compose up"],
          answer: 3,
          why: "Compose v2 is a Docker CLI plugin called as docker compose. The hyphenated Python tool is retired and docker stack is for Swarm."
        }
      ]
    },
    {
      id: "nginx-reverse-proxy",
      title: "Web servers, reverse proxies and TLS",
      mins: 100,
      summary: "Read and write Nginx configs with confidence: server blocks, locations, proxy_pass and upstream pools. You will terminate TLS with Let's Encrypt, enable HTTP/2, add caching and rate limiting, and diagnose 502 and 504 errors quickly.",
      sections: [
        {
          h: "What a reverse proxy does and why everyone runs one",
          p: [
            "A reverse proxy sits in front of your app servers and accepts client connections on their behalf. Clients see one address; the proxy decides which backend serves each request. A forward proxy is the opposite: it acts on behalf of clients reaching out.",
            "The proxy gives you one place for TLS termination, load balancing, compression, caching, rate limiting, request size limits, security headers and access logs. Your app can then speak plain HTTP on a private port and stay simple. Nginx, HAProxy, Envoy, Caddy and Traefik all fill this role; cloud load balancers (AWS ALB, GCP HTTPS LB) and Kubernetes ingress controllers are the same idea, managed."
          ]
        },
        {
          h: "How an Nginx config is structured",
          p: [
            "Nginx config is a tree of contexts. The main context sets worker processes. The events context sets worker_connections. The http context holds shared settings, upstream blocks and server blocks. Each server block is a virtual host matched by listen and server_name. Inside it, location blocks match the request URI.",
            "Location matching has rules worth memorising. Exact matches (=) win immediately. Then Nginx finds the longest prefix match; if that prefix is marked ^~ it stops there. Otherwise regex locations (~ and ~*) are checked in file order and the first match wins; if none match, the longest prefix is used.",
            "Always validate before reloading. nginx -t parses the config and reports errors. nginx -s reload (or systemctl reload nginx) starts new workers with the new config and gracefully retires the old ones, so no connections drop."
          ],
          list: [
            "Directives inherit downward from http to server to location, but array-like directives such as add_header and proxy_set_header are replaced, not merged, if you set any at a lower level.",
            "A trailing slash on proxy_pass changes path handling: proxy_pass http://app/ strips the matched location prefix; proxy_pass http://app passes the URI unchanged."
          ]
        },
        {
          h: "proxy_pass, upstreams and load balancing",
          p: [
            "An upstream block names a pool of backends. Nginx distributes requests round-robin by default. least_conn sends new requests to the server with the fewest active connections, which suits uneven request durations. ip_hash or hash gives stickiness when the app keeps session state locally (better to move that state out).",
            "Open-source Nginx does passive health checking: after max_fails failures within fail_timeout it marks a server down for a while. Active health checks need Nginx Plus or a different proxy. Use keepalive connections to upstreams to avoid a new TCP (and maybe TLS) handshake per request."
          ],
          code: {
            lang: "nginx",
            src: [
              "upstream api_pool {",
              "    least_conn;",
              "    server 10.0.1.10:8080 max_fails=3 fail_timeout=10s;",
              "    server 10.0.1.11:8080 max_fails=3 fail_timeout=10s;",
              "    keepalive 32;               # reuse upstream connections",
              "}",
              "",
              "server {",
              "    listen 443 ssl;",
              "    http2 on;                   # nginx 1.25.1+ syntax",
              "    server_name api.example.com;",
              "    ssl_certificate     /etc/letsencrypt/live/api.example.com/fullchain.pem;",
              "    ssl_certificate_key /etc/letsencrypt/live/api.example.com/privkey.pem;",
              "    ssl_protocols TLSv1.2 TLSv1.3;",
              "    client_max_body_size 10m;",
              "",
              "    location / {",
              "        proxy_pass http://api_pool;",
              "        proxy_http_version 1.1;          # required for upstream keepalive",
              "        proxy_set_header Connection \"\";",
              "        proxy_set_header Host $host;",
              "        proxy_set_header X-Real-IP $remote_addr;",
              "        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;",
              "        proxy_set_header X-Forwarded-Proto $scheme;",
              "        proxy_read_timeout 30s;",
              "    }",
              "}"
            ]
          }
        },
        {
          h: "TLS with Let's Encrypt and HTTP/2",
          p: [
            "TLS gives confidentiality, integrity and server authentication. Let's Encrypt issues free 90-day domain-validated certificates through the ACME protocol; certbot (or acme.sh, or Caddy's built-in client) proves you control the domain with an HTTP-01 challenge on port 80 or a DNS-01 TXT record. DNS-01 is required for wildcard certificates and works for hosts not reachable from the internet.",
            "Automate renewal. certbot installs a systemd timer that renews certificates within 30 days of expiry and can run a deploy hook to reload Nginx. Monitor expiry anyway; expired certificates are one of the most common and most embarrassing outages.",
            "Modern TLS settings: allow only TLS 1.2 and 1.3, let the server use the client's strong ciphers, enable OCSP stapling where your CA supports it, redirect HTTP to HTTPS, and add HSTS once you are sure everything works over HTTPS. HTTP/2 multiplexes many requests over one connection and compresses headers; enable it on the TLS listener. HTTP/3 runs over QUIC on UDP 443 and is supported in recent Nginx builds."
          ],
          code: {
            lang: "bash",
            src: [
              "# Obtain a cert and let certbot edit the nginx config",
              "sudo certbot --nginx -d example.com -d www.example.com",
              "# Wildcard via DNS challenge (needs a DNS plugin or manual TXT record)",
              "sudo certbot certonly --dns-route53 -d '*.example.com'",
              "# Test renewal without issuing",
              "sudo certbot renew --dry-run",
              "# Inspect what a server actually presents",
              "echo | openssl s_client -connect example.com:443 -servername example.com 2>/dev/null | openssl x509 -noout -dates -subject"
            ]
          }
        },
        {
          h: "Caching and rate limiting at the edge",
          p: [
            "proxy_cache stores upstream responses on disk keyed by URL (configurable), so repeat requests never hit the app. Respect Cache-Control from the app, cache only what is safe to share, and never cache responses that carry Set-Cookie or user-specific data. proxy_cache_use_stale lets Nginx serve old content when the backend errors, which turns a backend outage into a degraded experience instead of a hard one.",
            "limit_req implements a leaky-bucket rate limit per key, usually the client IP. Set a rate, allow a burst, and use nodelay so bursts are served immediately up to the limit. limit_conn caps concurrent connections per key. Return 429 instead of the default 503 so clients know to back off. Behind another load balancer, make sure the key is the real client IP (set_real_ip_from plus real_ip_header), or you will rate-limit your own load balancer."
          ],
          code: {
            lang: "nginx",
            src: [
              "# In http context",
              "limit_req_zone $binary_remote_addr zone=per_ip:10m rate=10r/s;",
              "proxy_cache_path /var/cache/nginx keys_zone=static:50m max_size=1g inactive=60m;",
              "",
              "# In a server block",
              "location /api/ {",
              "    limit_req zone=per_ip burst=20 nodelay;",
              "    limit_req_status 429;",
              "    proxy_pass http://api_pool;",
              "}",
              "location /assets/ {",
              "    proxy_cache static;",
              "    proxy_cache_valid 200 10m;",
              "    proxy_cache_use_stale error timeout updating http_502 http_503;",
              "    add_header X-Cache-Status $upstream_cache_status;",
              "    proxy_pass http://api_pool;",
              "}"
            ]
          }
        },
        {
          h: "Diagnosing 502 and 504",
          p: [
            "A 502 Bad Gateway means the proxy reached for the upstream and got something unusable: connection refused, connection reset, or an invalid response. A 504 Gateway Timeout means the upstream accepted the connection but did not answer within proxy_read_timeout (or connect timed out). A 503 usually means no healthy upstream or a rate limit. Know the difference; interviewers ask.",
            "Start with the Nginx error log, which says exactly what happened: 'connect() failed (111: Connection refused)', 'upstream prematurely closed connection', or 'upstream timed out (110)'. Then test the upstream directly from the proxy host with curl, bypassing Nginx."
          ],
          list: [
            "502: app not running or crashed, listening on 127.0.0.1 instead of 0.0.0.0, wrong port, SELinux blocking network connect (httpd_can_network_connect), PHP-FPM socket permissions.",
            "502: upstream closes keepalive connections sooner than the proxy expects; set the app's keepalive timeout longer than the proxy's (a classic ALB plus Node issue).",
            "502: response headers too large for proxy_buffer_size (big cookies or JWTs).",
            "504: slow queries or a blocked app thread pool; long-running endpoints that should be async jobs; proxy_read_timeout shorter than real request time.",
            "Both: security groups or firewalls between proxy and app, DNS for the upstream resolved once at startup and now stale."
          ]
        }
      ],
      cheats: [
        ["nginx -t", "Test the config syntax and referenced files"],
        ["nginx -T", "Dump the full effective config including includes"],
        ["systemctl reload nginx", "Graceful reload; existing connections finish on old workers"],
        ["tail -f /var/log/nginx/error.log", "First stop for 502/504 root cause"],
        ["proxy_pass http://pool/;", "Trailing slash strips the matched location prefix"],
        ["least_conn", "Load-balance to the backend with fewest active connections"],
        ["limit_req zone=z burst=20 nodelay", "Per-key rate limit with a burst allowance"],
        ["certbot renew --dry-run", "Verify automated renewal will work"],
        ["curl -vk --resolve host:443:IP https://host/", "Test a specific server for a hostname without changing DNS"],
        ["502 vs 504", "502: bad or no response from upstream. 504: upstream too slow"],
        ["X-Forwarded-For / X-Forwarded-Proto", "Tell the app the real client IP and original scheme"]
      ],
      lab: {
        goal: "Run two app containers behind an Nginx container in docker compose, load-balance across them, add rate limiting and caching, then deliberately cause and diagnose a 502 and a 504.",
        steps: [
          "Create a compose.yaml with two replicas of a simple app (for example traefik/whoami on port 80) named app1 and app2, plus nginx:stable publishing port 8080.",
          "Mount an nginx.conf with an upstream containing app1:80 and app2:80 and a location / that proxy_passes to it. Run docker compose up -d and curl localhost:8080 several times; the hostname in the response should alternate.",
          "Add limit_req_zone at 2r/s with burst=5 and limit_req_status 429. Run: for i in $(seq 1 30); do curl -s -o /dev/null -w '%{http_code} ' localhost:8080; done and confirm 429s appear.",
          "Stop both apps with docker compose stop app1 app2, curl again, and read docker compose logs nginx to find the connect() failed line behind the 502.",
          "Replace one app with a server that sleeps 10 seconds before answering, set proxy_read_timeout 3s, and confirm a 504 plus 'upstream timed out' in the log.",
          "Optional: generate a self-signed cert with openssl req -x509 -newkey rsa:2048 -nodes -days 30, enable listen 443 ssl and http2 on, and verify with curl -vk --http2 https://localhost:8443."
        ],
        check: "Responses alternate between backends, the rate limit returns 429 under load, and you can explain both the 502 and 504 from the exact Nginx error log lines."
      },
      interview: [
        {
          q: "Users report intermittent 502s from Nginx. Walk me through your debugging.",
          a: "First I check the Nginx error log for the exact upstream error, because 'connection refused', 'prematurely closed' and 'timed out' point to different causes. Intermittent usually means one bad backend in the pool or a keepalive mismatch, so I check which upstream address shows in the errors and curl each backend directly from the proxy host. If errors cluster on idle connections, the app's keepalive timeout is likely shorter than the proxy's, so the app closes a socket Nginx is about to reuse; the fix is a longer app timeout. I also check app restarts, OOM kills and deploys around the error times. Prevention is health checks, graceful shutdown on deploy and alerting on 5xx rate by upstream."
        },
        {
          q: "Where should TLS terminate, and what are the trade-offs?",
          a: "Commonly at the edge load balancer or reverse proxy, which centralises certificates, offloads crypto and lets the proxy inspect HTTP for routing, WAF and caching. The trade-off is that traffic from the proxy to the app is plaintext unless you re-encrypt. In regulated or zero-trust environments you either re-encrypt to the backend or use a service mesh with mTLS between services. TLS passthrough to the app keeps end-to-end encryption but loses L7 features at the proxy."
        },
        {
          q: "How does Let's Encrypt prove domain ownership, and when do you need DNS-01?",
          a: "The ACME client asks the CA for a challenge. With HTTP-01 it serves a token at a well-known path on port 80 and the CA fetches it. With DNS-01 it creates a TXT record under _acme-challenge for the domain. DNS-01 is needed for wildcard certificates and for hosts that are not reachable from the internet, but it requires API access to your DNS provider, so scope those credentials tightly. Either way, renewal must be automated because certificates last 90 days."
        },
        {
          q: "How would you rate-limit an API behind a cloud load balancer with Nginx?",
          a: "Use limit_req_zone keyed by client IP with a sensible rate and burst, and return 429. The catch is that behind a load balancer, remote_addr is the load balancer's IP, so I configure set_real_ip_from for the LB ranges and real_ip_header X-Forwarded-For to recover the real client. For authenticated APIs I prefer keying on an API key or user ID header, because many users can share one NAT IP. For a horizontally scaled proxy tier, limits are per Nginx instance, so a global limit needs a shared store or an API gateway."
        },
        {
          q: "What is the difference between round-robin, least connections and IP hash?",
          a: "Round-robin rotates through backends and works well when requests are uniform. Least connections sends new requests to the backend with the fewest active connections, which handles mixed slow and fast requests better. IP hash pins a client to one backend, which gives stickiness for apps with local session state but distributes unevenly when many clients share an IP. The better fix for stickiness is to externalise session state so any backend can serve any request."
        }
      ],
      quiz: [
        {
          q: "Nginx returns 504 Gateway Timeout. What is the most likely meaning?",
          options: ["The upstream refused the connection", "The upstream accepted but did not respond within the timeout", "The client sent a request that was too large", "The TLS certificate expired"],
          answer: 1,
          why: "504 means the upstream was too slow. Refused connections produce 502, large bodies produce 413, and certificate problems fail the TLS handshake before any HTTP status."
        },
        {
          q: "With 'location /api/ { proxy_pass http://app/; }', a request for /api/users reaches the backend as:",
          options: ["/api/users", "/api/api/users", "/users", "/"],
          answer: 2,
          why: "When proxy_pass includes a URI (here the trailing slash), Nginx replaces the matched location prefix /api/ with /, so the backend sees /users."
        },
        {
          q: "Which challenge type is required for a wildcard Let's Encrypt certificate?",
          options: ["HTTP-01", "TLS-ALPN-01", "Either HTTP-01 or DNS-01", "DNS-01"],
          answer: 3,
          why: "Let's Encrypt only issues wildcard certificates with DNS-01, because proving control of every subdomain requires control of the DNS zone."
        },
        {
          q: "What must you set for Nginx upstream keepalive connections to work?",
          options: ["proxy_http_version 1.1 and clear the Connection header", "http2 on in the upstream block", "ip_hash", "proxy_buffering off"],
          answer: 0,
          why: "Nginx speaks HTTP/1.0 to upstreams by default and sends Connection: close. Upstream keepalive needs HTTP/1.1 and an empty Connection header."
        }
      ]
    },
    {
      id: "ci-cd-pipelines",
      title: "CI/CD pipelines",
      mins: 120,
      summary: "Design a pipeline that goes from commit to production with fast feedback and safe gates. You will write GitHub Actions workflows with jobs, matrices, caching, artifacts, environments and OIDC-based cloud access, compare them with GitLab CI, and harden the pipeline itself against supply-chain attacks.",
      sections: [
        {
          h: "CI, continuous delivery and continuous deployment",
          p: [
            "Continuous integration means everyone merges small changes to the main branch often, and every change is automatically built and tested. The point is fast feedback: a broken build is found in minutes, not at the end of a sprint. Continuous delivery means every passing commit produces a deployable artifact and can be released with one approved click. Continuous deployment goes further: every passing commit goes to production automatically.",
            "A typical pipeline has stages: lint and static checks, build, unit tests, package (image build and push), security scans, deploy to a staging environment, integration or smoke tests, and promotion to production. Keep the first feedback stage under about ten minutes. Slow pipelines push developers to batch changes, which is exactly what CI is meant to stop.",
            "Build once, promote many. Build the image a single time, tag it with the commit SHA, and deploy that same artifact to staging and production. Rebuilding per environment means production runs something you never tested."
          ]
        },
        {
          h: "GitHub Actions building blocks",
          p: [
            "A workflow is a YAML file in .github/workflows triggered by events such as push, pull_request, schedule, workflow_dispatch or release. A workflow contains jobs. Each job runs on a fresh runner (GitHub-hosted or self-hosted) and is a list of steps. Steps either run shell commands or use reusable actions such as actions/checkout@v4.",
            "Jobs run in parallel by default; needs: creates ordering and lets a job read another job's outputs. A matrix fans one job out across combinations such as language versions or operating systems. Concurrency groups cancel superseded runs on the same branch, which saves runner minutes and prevents two deploys racing."
          ],
          code: {
            lang: "yaml",
            src: [
              "name: ci",
              "on:",
              "  pull_request:",
              "  push:",
              "    branches: [main]",
              "permissions:",
              "  contents: read            # least privilege by default",
              "concurrency:",
              "  group: ci-${{ github.ref }}",
              "  cancel-in-progress: true",
              "jobs:",
              "  test:",
              "    runs-on: ubuntu-latest",
              "    strategy:",
              "      matrix:",
              "        node: [20, 22]",
              "    steps:",
              "      - uses: actions/checkout@v4",
              "      - uses: actions/setup-node@v4",
              "        with:",
              "          node-version: ${{ matrix.node }}",
              "          cache: npm           # caches ~/.npm keyed on the lockfile",
              "      - run: npm ci",
              "      - run: npm test -- --ci"
            ]
          }
        },
        {
          h: "Caching and artifacts are different tools",
          p: [
            "A cache speeds up future runs by restoring things that are expensive to recreate, such as package downloads or build caches. It is keyed, usually on a hash of the lockfile, and a miss is fine: the job just runs slower. Use setup-* actions' built-in cache option or actions/cache@v4, and for Docker builds use the BuildKit GitHub Actions cache backend (cache-from type=gha).",
            "An artifact passes the output of one job to another job or keeps it for humans to download: test reports, coverage, compiled binaries. Use actions/upload-artifact@v4 and actions/download-artifact@v4. Do not use the cache for things you must have; do not use artifacts as a cache."
          ]
        },
        {
          h: "Secrets and OIDC: stop storing cloud keys in CI",
          p: [
            "Repository and environment secrets are encrypted and masked in logs, but long-lived cloud access keys stored as secrets are a liability. They leak through logs, forks and compromised actions, and they rarely get rotated.",
            "OIDC federation fixes this. The workflow requests a short-lived signed token from GitHub's OIDC provider. Your cloud trusts that provider and exchanges the token for temporary credentials. In AWS you create an IAM OIDC identity provider and a role whose trust policy only allows tokens whose sub claim matches your repo and, ideally, a specific branch or environment. No static keys exist to steal.",
            "Scope the trust tightly. A trust policy that allows repo:my-org/* lets any repository in the org assume the role. Match repo:my-org/my-app:environment:production for production deploy roles."
          ],
          code: {
            lang: "yaml",
            src: [
              "  deploy:",
              "    needs: build",
              "    runs-on: ubuntu-latest",
              "    environment: production      # gated by required reviewers",
              "    permissions:",
              "      id-token: write            # allow requesting the OIDC token",
              "      contents: read",
              "    steps:",
              "      - uses: actions/checkout@v4",
              "      - uses: aws-actions/configure-aws-credentials@v4",
              "        with:",
              "          role-to-assume: arn:aws:iam::123456789012:role/gha-deploy-prod",
              "          aws-region: eu-west-1",
              "      - run: ./scripts/deploy.sh ${{ needs.build.outputs.image }}"
            ]
          }
        },
        {
          h: "Environments, approvals and promotion",
          p: [
            "GitHub environments (staging, production) attach protection rules to the jobs that target them: required reviewers, wait timers, and restrictions on which branches or tags may deploy. Environment-scoped secrets only become available once those rules pass, so a pull request from a feature branch cannot read production secrets.",
            "Model promotion explicitly. Merge to main builds and deploys to staging automatically; production waits for approval or for automated checks such as a smoke test and error-rate gate. In GitOps setups the pipeline does not deploy at all: it updates an image tag in a config repo and Argo CD or Flux pulls the change into the cluster."
          ]
        },
        {
          h: "GitLab CI in one paragraph",
          p: [
            "GitLab CI defines everything in one .gitlab-ci.yml. You declare stages, and jobs are assigned to a stage; stages run in order and jobs within a stage run in parallel (or use needs: to build a DAG). Runners are registered agents, often with Docker or Kubernetes executors. Rules (rules:) control when jobs run, environments and protected branches gate deploys, artifacts and cache work much like Actions, and GitLab also supports OIDC via id_tokens. Templates come through include: and extends: instead of marketplace actions. If you know one system well, the concepts map directly; interviewers care that you understand stages, DAGs, runners, secrets and gating, not syntax."
          ]
        },
        {
          h: "Securing the pipeline itself",
          p: [
            "Your pipeline has write access to production, so it is a prime target. Supply-chain attacks such as compromised third-party actions have stolen secrets from thousands of repositories. Treat CI config as production code."
          ],
          list: [
            "Set top-level permissions: contents: read and grant more per job only where needed.",
            "Pin third-party actions to a full commit SHA, not a moving tag, and let Dependabot or Renovate update the pins.",
            "Never run untrusted fork code with secrets. Avoid pull_request_target with a checkout of the PR head; it runs with write tokens and secrets.",
            "Do not interpolate untrusted input such as PR titles directly into run: scripts; pass it through env: to avoid script injection.",
            "Use ephemeral self-hosted runners, and never attach persistent self-hosted runners to public repositories.",
            "Protect main with required reviews and status checks, require CODEOWNERS review for workflow file changes, and sign or attest build artifacts (SLSA provenance, cosign)."
          ]
        }
      ],
      cheats: [
        ["on: pull_request / push / workflow_dispatch", "Common workflow triggers: PR checks, merges, manual runs"],
        ["needs: [build]", "Run after another job and read its outputs"],
        ["strategy.matrix", "Fan a job out across versions or platforms"],
        ["concurrency + cancel-in-progress", "Cancel stale runs on the same branch"],
        ["actions/cache@v4", "Restore and save dependency caches keyed on a hash"],
        ["actions/upload-artifact@v4", "Pass files between jobs or keep reports"],
        ["permissions: id-token: write", "Allow the job to request an OIDC token"],
        ["environment: production", "Apply reviewers, branch rules and env secrets"],
        ["${{ secrets.NAME }}", "Read an encrypted secret (masked in logs)"],
        ["uses: owner/action@FULL_SHA", "Pin a third-party action immutably"],
        ["gh run watch / gh run view --log-failed", "Follow a run or print only failed step logs from the CLI"],
        ["GitLab: stages + needs", "Ordered stages, or a DAG with needs"]
      ],
      lab: {
        goal: "Build a GitHub Actions pipeline for a small containerised app that tests on a matrix, builds and pushes an image tagged with the SHA to GHCR using the built-in token, and deploys to a protected 'production' environment that requires your approval.",
        steps: [
          "Create a public repo with a small app, tests and a Dockerfile. Add .github/workflows/ci.yml with permissions: contents: read and a test job using a matrix of two runtime versions with dependency caching.",
          "Add a build job with needs: test, permissions packages: write, docker/login-action@v3 to ghcr.io using secrets.GITHUB_TOKEN, and docker/build-push-action@v6 with tags ghcr.io/OWNER/REPO:${{ github.sha }} and cache-from: type=gha, cache-to: type=gha,mode=max.",
          "Expose the image reference as a job output and add a deploy job with needs: build and environment: production.",
          "In repo Settings, Environments, create 'production' with yourself as a required reviewer and restrict it to the main branch.",
          "Push to main and watch with gh run watch. Approve the deploy in the UI. Push again and compare build time to confirm the cache hit.",
          "Add a Trivy scan step (aquasecurity/trivy-action) that fails on CRITICAL, then intentionally use an old base image to see it fail.",
          "Stretch: set up an AWS IAM OIDC provider for token.actions.githubusercontent.com and a role trusted only for repo:OWNER/REPO:environment:production, then run aws sts get-caller-identity in the deploy job."
        ],
        check: "PRs show a test matrix status, merges push an image tagged with the commit SHA, the deploy job pauses until you approve, the second build is noticeably faster, and a vulnerable base image fails the pipeline."
      },
      interview: [
        {
          q: "Design a CI/CD pipeline for a containerised microservice.",
          a: "On pull requests: lint, unit tests and a build to give feedback in under ten minutes, plus SAST and dependency scanning. On merge to main: build the image once, tag with the commit SHA, scan it, sign it and push to the registry. Deploy that exact digest to staging automatically, run smoke and integration tests, then promote to production through an approval or automated gates using a canary with metric checks. Cloud access uses OIDC with per-environment roles, and rollback is redeploying the previous digest. The trade-off is between speed and safety; I keep PR checks fast and put heavier tests on the path to production."
        },
        {
          q: "How do you give a CI pipeline access to AWS without storing access keys?",
          a: "Use OIDC federation. Create an IAM OIDC identity provider for GitHub's token issuer and an IAM role whose trust policy checks the audience is sts.amazonaws.com and the sub claim matches the specific repo and branch or environment. The job gets permissions id-token: write and uses configure-aws-credentials to exchange its token for short-lived STS credentials. Nothing long-lived exists to leak, credentials expire on their own, and CloudTrail shows which workflow assumed the role. Keep separate roles for plan, staging and production with least-privilege policies."
        },
        {
          q: "Your pipeline takes 40 minutes. How do you speed it up?",
          a: "First measure where the time goes per job and step rather than guessing. Common wins are dependency caching keyed on lockfiles, Docker layer caching via BuildKit cache backends, splitting tests and running them in parallel shards, running independent jobs concurrently instead of serially, and only running affected tests or services in a monorepo. Cancel superseded runs with concurrency groups. Larger runners help for CPU-bound builds. I would also move slow end-to-end tests off the PR path to a post-merge stage, keeping a small smoke set on PRs, which trades a little coverage for much faster feedback."
        },
        {
          q: "What are the main security risks in GitHub Actions and how do you mitigate them?",
          a: "Over-privileged GITHUB_TOKEN, compromised third-party actions, script injection from untrusted inputs, secret exposure to fork PRs via pull_request_target, and persistent self-hosted runners that keep state between jobs. Mitigations: default permissions to read and elevate per job, pin actions to full SHAs, pass untrusted inputs through env vars rather than inline expressions, keep secrets in protected environments, use OIDC instead of static keys, and use ephemeral runners. Also require review for workflow changes through CODEOWNERS."
        },
        {
          q: "What is the difference between continuous delivery and continuous deployment?",
          a: "Both keep main always releasable with automated build and test. Continuous delivery stops before production: a human or a business decision triggers the release. Continuous deployment releases every passing commit automatically. Continuous deployment needs strong automated testing, observability, feature flags and fast rollback, because no human checks each change. Many teams do continuous deployment to staging and continuous delivery to production."
        }
      ],
      quiz: [
        {
          q: "What does 'build once, promote many' protect against?",
          options: ["Slow builds", "Running an untested artifact in production because it was rebuilt per environment", "Secrets leaking into logs", "Merge conflicts"],
          answer: 1,
          why: "Rebuilding per environment can pull different dependencies or base images, so production gets an artifact that was never tested. Promoting one digest keeps what you tested identical to what you ship."
        },
        {
          q: "Which permission must a GitHub Actions job have to use OIDC for cloud login?",
          options: ["contents: write", "packages: write", "actions: write", "id-token: write"],
          answer: 3,
          why: "id-token: write allows the job to request an OIDC JWT from GitHub, which the cloud provider exchanges for short-lived credentials."
        },
        {
          q: "A job needs the compiled binary from a previous job in the same run. What should you use?",
          options: ["actions/upload-artifact and download-artifact", "actions/cache", "An environment secret", "A matrix"],
          answer: 0,
          why: "Artifacts reliably pass files between jobs. Caches are best-effort and keyed for reuse across runs, so a miss would break the job."
        },
        {
          q: "Why pin third-party actions to a full commit SHA?",
          options: ["It makes the workflow run faster", "GitHub requires it for public repos", "Tags can be moved to malicious code, while a SHA is immutable", "SHAs enable caching"],
          answer: 2,
          why: "Tags like v1 are mutable; if the action's repo is compromised the tag can point to new code. A full SHA always refers to the exact code you reviewed."
        }
      ]
    },
    {
      id: "release-strategies",
      title: "Release strategies",
      mins: 90,
      summary: "Choose and explain the right rollout pattern for a change: rolling, blue/green, canary, feature flags or a dark launch. You will plan rollbacks that actually work, run schema changes safely with expand and contract, and describe progressive delivery with automated analysis.",
      sections: [
        {
          h: "Deploy is not release",
          p: [
            "Deploying puts new code on servers. Releasing exposes new behaviour to users. Separating them is the single biggest lever for safe change. If you can deploy code dark and turn it on gradually, a bad change affects a few users for a few minutes instead of everyone until someone notices.",
            "Every strategy below trades off three things: blast radius (how many users see a bad change), cost (extra capacity during rollout) and complexity (routing, tooling, state). Small, frequent changes make all strategies safer because each change has less to go wrong and is easier to reason about."
          ]
        },
        {
          h: "Rolling and blue/green",
          p: [
            "A rolling update replaces instances a few at a time. Kubernetes Deployments do this by default, controlled by maxSurge (extra pods allowed) and maxUnavailable (pods allowed to be down). It needs no extra environment and readiness probes stop traffic reaching pods that are not ready. The downside is that old and new versions serve traffic side by side for a while, and rollback is another rolling update, so it is not instant.",
            "Blue/green runs two full environments. Blue serves production; you deploy green, test it in place, then switch the router (load balancer target group, DNS, or Kubernetes Service selector) to green. Rollback is flipping back, which takes seconds. The costs are double capacity during the switch and the fact that the cut is all-or-nothing: if a bug only appears under real traffic, everyone gets it at once. Shared databases must work with both versions."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Rolling update tuned for zero downtime",
              "spec:",
              "  replicas: 6",
              "  strategy:",
              "    type: RollingUpdate",
              "    rollingUpdate:",
              "      maxSurge: 25%        # up to 2 extra pods during rollout",
              "      maxUnavailable: 0    # never drop below 6 ready pods",
              "  minReadySeconds: 10     # pod must stay ready 10s to count",
              "  template:",
              "    spec:",
              "      containers:",
              "        - name: api",
              "          readinessProbe:",
              "            httpGet: { path: /ready, port: 8080 }",
              "            periodSeconds: 5"
            ]
          }
        },
        {
          h: "Canary and progressive delivery",
          p: [
            "A canary sends a small slice of real traffic, say 1 to 5 percent, to the new version while the rest stays on the old. You compare the canary's error rate, latency and business metrics with the baseline. If they hold, you step up: 5, 25, 50, 100 percent. If they degrade, you route all traffic back. Blast radius is small and you test with real users and data.",
            "Progressive delivery automates this. Argo Rollouts or Flagger on Kubernetes, AWS CodeDeploy, or a service mesh shift weights step by step and run analysis queries against Prometheus or Datadog between steps. If a metric breaches its threshold the tool aborts and rolls back with no human in the loop.",
            "Canaries need enough traffic to be statistically meaningful and good per-version metrics. With very low traffic, a 1 percent canary might see a handful of requests and tell you nothing; use longer steps or synthetic traffic."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Argo Rollouts canary with automated analysis",
              "apiVersion: argoproj.io/v1alpha1",
              "kind: Rollout",
              "spec:",
              "  strategy:",
              "    canary:",
              "      steps:",
              "        - setWeight: 5",
              "        - pause: { duration: 10m }",
              "        - analysis:",
              "            templates: [{ templateName: error-rate-below-1pct }]",
              "        - setWeight: 25",
              "        - pause: { duration: 10m }",
              "        - setWeight: 100"
            ]
          }
        },
        {
          h: "Feature flags and dark launches",
          p: [
            "A feature flag wraps new behaviour in a runtime check. Code ships to production turned off, then you enable it for internal users, a percentage of customers, or a region, without a deploy. Turning it off is the fastest rollback there is. Tools include LaunchDarkly, Unleash, Flagsmith and the OpenFeature standard for vendor-neutral SDKs.",
            "A dark launch runs new code paths in production without users seeing the result, for example sending a copy of traffic to a new service and discarding its responses, or computing a new recommendation in parallel and logging the difference. It proves performance and correctness under real load before anyone depends on it.",
            "Flags have a cost. Each one doubles the code paths to test, and stale flags become hidden debt and outage risk. Give every flag an owner and an expiry, and remove release flags once the rollout finishes. Keep long-lived operational flags (kill switches) separate and documented."
          ]
        },
        {
          h: "Rollbacks and database migrations: expand and contract",
          p: [
            "Rolling back code is easy if you kept the previous artifact. Rolling back data is not. A migration that drops or renames a column breaks the old version instantly, so a code rollback will not save you. The rule is that every schema change must be compatible with both the version running now and the version you are deploying.",
            "Expand and contract (also called parallel change) splits a breaking change into safe steps. Expand: add the new column or table, nullable or with a default. Migrate: deploy code that writes to both old and new, backfill existing rows in batches, then switch reads to the new. Contract: once nothing reads the old field and you are confident you will not roll back, drop it in a later release.",
            "Run migrations as a separate, idempotent step before the code that needs them, not on application start across many replicas. Watch for locking: adding an index without CONCURRENTLY in Postgres, or rewriting a large table, can lock writes for minutes. Test migrations on a production-sized copy."
          ],
          list: [
            "Release 1: add column email_normalized (nullable). Old code ignores it.",
            "Release 2: write to both columns; backfill old rows in batches.",
            "Release 3: read from email_normalized; keep writing both.",
            "Release 4: stop writing the old column. Release 5: drop it."
          ]
        },
        {
          h: "Choosing a strategy",
          p: [
            "There is no single best strategy; interviewers want to hear you pick based on context. Most mature teams combine them: rolling or canary deployments for the binary, feature flags for user-facing behaviour, and expand and contract for data."
          ],
          list: [
            "Rolling: default for stateless services, cheap, slower rollback, mixed versions during rollout.",
            "Blue/green: instant switch and rollback, double capacity, all-or-nothing exposure; good for monoliths and when you need a pre-switch verification window.",
            "Canary: smallest blast radius with real traffic, needs traffic splitting and solid metrics.",
            "Feature flags: decouple release from deploy, target users, instant kill switch; adds code complexity.",
            "Recreate (stop all, start all): accept downtime when versions cannot coexist, e.g. some stateful or licence-bound apps."
          ]
        }
      ],
      cheats: [
        ["kubectl rollout status deploy/api", "Wait for and report rollout progress"],
        ["kubectl rollout undo deploy/api", "Roll back to the previous ReplicaSet"],
        ["kubectl rollout history deploy/api", "List revisions available for rollback"],
        ["kubectl rollout pause / resume deploy/api", "Freeze or continue a rollout mid-way"],
        ["maxSurge / maxUnavailable", "Extra pods allowed and pods allowed down during a rolling update"],
        ["kubectl argo rollouts promote ROLLOUT", "Advance an Argo Rollouts canary past a pause"],
        ["kubectl argo rollouts abort ROLLOUT", "Abort a canary and send all traffic back to stable"],
        ["Expand and contract", "Add new schema, dual-write and backfill, switch reads, then remove old"],
        ["CREATE INDEX CONCURRENTLY", "Postgres index build without blocking writes"],
        ["Kill switch", "Long-lived flag to turn off a feature or dependency instantly"],
        ["Blast radius", "How many users a bad change can affect"]
      ],
      lab: {
        goal: "On a local kind cluster, perform a zero-downtime rolling update, a manual blue/green switch with a Service selector, and a canary with Argo Rollouts, then roll each back.",
        steps: [
          "Create a cluster with kind create cluster --name release. Deploy a Deployment of 4 replicas of an image that prints its version (for example hashicorp/http-echo with -text=v1) and a Service.",
          "In a second terminal run a loop: while true; do curl -s localhost:8080; sleep 0.2; done after kubectl port-forward svc/web 8080:80. Change the args to v2 with maxUnavailable: 0 and watch versions shift without errors. Then run kubectl rollout undo deploy/web.",
          "Blue/green: create two Deployments labelled version: blue and version: green and a Service selecting version: blue. Switch with kubectl patch svc web -p '{\"spec\":{\"selector\":{\"app\":\"web\",\"version\":\"green\"}}}' and observe the instant cut. Patch back to roll back.",
          "Install Argo Rollouts: kubectl create namespace argo-rollouts and kubectl apply -n argo-rollouts -f https://github.com/argoproj/argo-rollouts/releases/latest/download/install.yaml. Install the kubectl plugin.",
          "Convert the app to a Rollout with canary steps setWeight 25, pause, setWeight 50, pause. Change the image args and watch with kubectl argo rollouts get rollout web --watch.",
          "Promote once with kubectl argo rollouts promote web, then abort the next rollout with kubectl argo rollouts abort web and confirm traffic returns to stable."
        ],
        check: "Your curl loop shows no failed requests during the rolling update, the blue/green switch flips all responses at once, and the canary shows mixed versions at each weight and returns fully to stable on abort."
      },
      interview: [
        {
          q: "Compare blue/green and canary deployments. When would you choose each?",
          a: "Blue/green runs two full environments and switches all traffic at once, so rollback is instant but every user sees a bad release the moment you switch, and you pay for double capacity. Canary shifts a small percentage of real traffic first and grows it while watching metrics, so the blast radius is small, but it needs traffic splitting, per-version metrics and enough traffic to judge. I choose blue/green for systems where versions cannot easily run side by side or where I want a full pre-switch verification. I choose canary for high-traffic services where catching issues with 1 to 5 percent of users is worth the extra tooling."
        },
        {
          q: "How do you roll out a database schema change with zero downtime?",
          a: "Use expand and contract so every step works with both the old and new code. First add the new structure in a backward-compatible way, such as a nullable column. Then deploy code that writes to both, backfill in batches, and switch reads to the new structure. Only after the new version is stable and rollback is no longer needed do you drop the old column in a later release. I run migrations as a separate pipeline step, make them idempotent, avoid long locks with concurrent index builds, and test them against production-sized data."
        },
        {
          q: "What are feature flags good for, and what are the risks?",
          a: "They decouple deploy from release, so code ships dark and is turned on gradually for internal users, a percentage or specific tenants, and turned off instantly if it misbehaves. They also enable A/B testing and kill switches for risky dependencies. The risks are combinatorial testing complexity, stale flags piling up as dead code, and a flag service becoming a critical dependency. I mitigate with owners and expiry dates on release flags, cleaning them up after rollout, safe defaults when the flag service is unreachable, and audit logs for flag changes."
        },
        {
          q: "A deploy went out and error rates spiked. What do you do?",
          a: "Mitigate first, diagnose second. If the timing correlates with the deploy, roll back or turn off the flag immediately rather than debugging live, because restoring service matters more than understanding the bug right now. Then confirm recovery in metrics, communicate in the incident channel, and investigate using logs, traces and the diff. Afterwards I would ask why the rollout did not catch it: was there a canary step with automated analysis on error rate, and if not, add one. If the rollback is blocked by a schema change, that points to a missing expand and contract step."
        },
        {
          q: "What does progressive delivery mean in practice?",
          a: "It is continuous delivery where exposure grows in controlled steps and each step is gated by automated checks. A tool like Argo Rollouts, Flagger or a deployment service shifts traffic weights, runs metric queries such as error rate and p99 latency against the stable baseline, and automatically aborts and rolls back on a breach. It can combine with feature flags to target user segments. The benefit is that humans set the policy once and the system enforces it on every release."
        }
      ],
      quiz: [
        {
          q: "Which strategy gives the fastest rollback but exposes all users at once when you switch?",
          options: ["Rolling update", "Canary", "Blue/green", "Feature flag at 1 percent"],
          answer: 2,
          why: "Blue/green flips all traffic at once and back again just as fast. Rolling and canary expose users gradually; a flag at 1 percent limits exposure."
        },
        {
          q: "In a Kubernetes rolling update, what does maxUnavailable: 0 guarantee?",
          options: ["No extra pods are created", "Ready capacity never drops below the desired replica count during rollout", "The rollout is instant", "Old and new versions never run together"],
          answer: 1,
          why: "With maxUnavailable 0, Kubernetes only removes old pods after new ones are ready, so it must surge above the replica count. Versions still overlap."
        },
        {
          q: "You need to rename a column used by a live service. What is the safe first step?",
          options: ["Add the new column alongside the old one", "Rename the column, then deploy new code", "Deploy code that reads only the new column", "Drop the old column in a maintenance window"],
          answer: 0,
          why: "Expand and contract starts by adding the new structure so both old and new code work. Renaming or switching reads first breaks the running version."
        },
        {
          q: "What is a dark launch?",
          options: ["Deploying only at night", "Turning off monitoring during a release", "A release with no changelog", "Running new code in production on real traffic without users seeing its results"],
          answer: 3,
          why: "A dark launch exercises new code paths under real load, often by mirroring traffic or computing results in parallel, without exposing the output to users."
        }
      ]
    }
  ]
});
