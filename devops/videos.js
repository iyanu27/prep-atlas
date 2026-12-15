// Every video ID below was checked against YouTube's oEmbed endpoint on 2026-12-15.
// y = YouTube video ID, t = title, c = channel, w = why to watch it after reading.
window.DEVOPS_VIDEOS = {
  career: {
    stories: [
      { y: "oZtsgY5QZRs", t: "How I Became a DevOps Engineer as a Fresher in 6 Months", c: "Ayaan Khan", w: "A first-person account of going from fresher to a DevOps role: what he learned, in what order, and the free resources he used." },
      { y: "yJOcdVGsCi4", t: "Fresher to Remote DevOps Engineer: My Career Journey and Lessons Learned", c: "Cloud Champ", w: "How one engineer landed a remote DevOps job as a fresher, including the mistakes worth avoiding." },
      { y: "ZouSvvcYsBA", t: "Best Resume Format in 2026: I Got My Dream Job", c: "ManishCareerTalks", w: "Walks through the resume that got him interview calls for DevOps and SRE roles, with an ATS-friendly format." }
    ],
    cv: [
      { y: "9hZcweB9NuA", t: "I Reviewed 100 DevOps Resumes and Found 9 Common Mistakes", c: "Abhishek Veeramalla", w: "Start here. Check your CV against each mistake before you send it anywhere." },
      { y: "F8uJk7c1rOM", t: "90 Percent of DevOps Resumes Are the Same", c: "Abhishek Veeramalla", w: "Why copy-pasted tool lists get ignored, and how to make yours stand out with real project detail." },
      { y: "kwtdfUIwOeU", t: "How Non-DevOps, Non-IT, Career-Gap and Fresher Candidates Show DevOps Experience on a Resume", c: "Abhishek Veeramalla", w: "A two-hour masterclass. Watch it if you're switching into DevOps or don't have a DevOps job title yet." },
      { y: "gl6-u5MrRaM", t: "Cloud / DevOps Engineer Resume Making", c: "Sandip Das", w: "Builds a Cloud/DevOps resume section by section." },
      { y: "X6Kw2_wZr1E", t: "5 Resume Projects for Cloud and DevOps Jobs", c: "Vishakha Sadhwani", w: "Project ideas recruiters respond to. Compare them with the capstones here and pick the ones that match your target roles." },
      { y: "Vdrmia6IoyE", t: "How to Get a DevOps Job Without Any IT Experience in 2025", c: "DevOps With Mike", w: "A realistic plan for career changers: what to learn, what to build and how to apply." }
    ]
  },
  modules: {
    m1: [{ y: "j5Zsa_eOXeY", t: "DevOps Engineering Course for Beginners", c: "freeCodeCamp.org", w: "A long-form tour of the whole DevOps toolchain. Good to watch once you've finished Foundations, so the later modules have a map." }],
    m2: [{ y: "3c-iBn73dDE", t: "Docker Tutorial for Beginners (full course)", c: "TechWorld with Nana", w: "Three hours of Docker from scratch with demos. Watch it if containers still feel abstract after the lessons." }],
    m3: [{ y: "7xngnjfIlK4", t: "Complete Terraform Course: From Beginner to Pro", c: "DevOps Directive", w: "Builds real AWS infrastructure with Terraform step by step, including state, modules and testing." }],
    m4: [{ y: "X48VuDVv0do", t: "Kubernetes Tutorial for Beginners (full course)", c: "TechWorld with Nana", w: "The most-watched Kubernetes course on YouTube. It walks through every core object with a running demo." },
         { y: "2T86xAtR6Fo", t: "Complete Kubernetes Course: From Beginner to Pro", c: "DevOps Directive", w: "A newer, more hands-on course that goes further into production topics: Helm, operators, multi-environment deploys." }],
    m5: [{ y: "tEylFyxbDLE", t: "SLIs, SLOs, SLAs, oh my!", c: "Google Cloud Tech", w: "Short and precise. The clearest explanation of SLOs from the people who coined the practice." }],
    m7: [{ y: "40gKzHQWgP0", t: "Envoy Proxy Crash Course: Architecture, L7 and L4 Proxying, HTTP/2, TLS", c: "Hussein Nasser", w: "A long, careful walkthrough of how Envoy actually handles connections. It ties together the whole module." }],
    m8: [{ y: "20ZYhXpwJtY", t: "Building an Internal Developer Platform with Backstage, Crossplane, ArgoCD and vCluster", c: "Platform Engineering", w: "Shows how the pieces from this module fit into one platform." }],
    m6: [{ y: "6weN90XdDvU", t: "DevOps Project with Resume and Interview Preparation", c: "Abhishek Veeramalla", w: "An end-to-end project plus how to put it on your CV and talk about it in interviews." }]
  },
  lessons: {
    "devops-sre-roles": [
      { y: "9pZ2xmsSDdo", t: "DevOps Roadmap: How to become a DevOps Engineer", c: "TechWorld with Nana", w: "Explains what DevOps engineers actually do day to day and the order to learn the tools in." },
      { y: "uTEL8Ff1Zvk", t: "What's the Difference Between DevOps and SRE?", c: "Google Cloud Tech", w: "Five minutes on how SRE implements DevOps ideas. Useful for the \"what's the difference\" interview question." }
    ],
    "linux-essentials": [
      { y: "ROjZy1WbCIA", t: "Linux Operating System: Crash Course for Beginners", c: "freeCodeCamp.org", w: "A short refresher on the filesystem, permissions and processes." },
      { y: "sWbUDq4S6Y8", t: "Introduction to Linux: Full Course for Beginners", c: "freeCodeCamp.org", w: "The full course, based on the Linux Foundation material. Watch the sections on processes, systemd and networking." }
    ],
    "bash-scripting": [
      { y: "tK9Oc6AEnR4", t: "Bash Scripting Tutorial for Beginners", c: "freeCodeCamp.org", w: "Variables, conditionals, loops and functions, typed out live. Pause and copy along." }
    ],
    "networking-for-devops": [
      { y: "27r4Bzuj5NQ", t: "Everything You Need to Know About DNS", c: "ByteByteGo", w: "Animated walkthrough of a DNS lookup, resolver to root to authoritative server." },
      { y: "qiQR5rTSshw", t: "Computer Networking Course: Network Engineering", c: "freeCodeCamp.org", w: "Deep reference course. Pick the chapters on TCP/IP, subnetting and ports rather than watching it all." }
    ],
    "git-workflows": [
      { y: "RGOj5yH7evk", t: "Git and GitHub for Beginners: Crash Course", c: "freeCodeCamp.org", w: "Covers branches, merges and pull requests on GitHub. Skip ahead if you already commit daily." }
    ],
    "python-automation": [
      { y: "PXMJ6FS7llk", t: "Automate with Python: Full Course for Beginners", c: "freeCodeCamp.org", w: "Builds several small automation scripts end to end, including working with files, web requests and scheduling." }
    ],
    "docker-containers": [
      { y: "Gjnup-PuquQ", t: "Docker in 100 Seconds", c: "Fireship", w: "A fast recap of images, containers and Dockerfiles. Watch it straight after the lesson." },
      { y: "pg19Z8LL06w", t: "Docker Crash Course for Absolute Beginners", c: "TechWorld with Nana", w: "One hour with clear animations and a demo: build, run, push and compose." },
      { y: "RqTEHSBrYFw", t: "Complete Docker Course: From Beginner to Pro", c: "DevOps Directive", w: "Goes deeper on multi-stage builds, security and dev workflows. Matches the production habits in the lesson." }
    ],
    "nginx-reverse-proxy": [
      { y: "JKxlsvZXG7c", t: "NGINX Explained in 100 Seconds", c: "Fireship", w: "A quick picture of what Nginx does as web server, reverse proxy and load balancer." }
    ],
    "ci-cd-pipelines": [
      { y: "42UP1fxi2SY", t: "CI/CD in 5 Minutes", c: "ByteByteGo", w: "The concepts in one diagram: what CI covers, what CD covers and where the gates sit." },
      { y: "R8_veQiYBjI", t: "GitHub Actions Tutorial: Basic Concepts and CI/CD Pipeline with Docker", c: "TechWorld with Nana", w: "Builds a real workflow that tests, builds and pushes a Docker image." }
    ],
    "release-strategies": [
      { y: "AWVTKBUnoIg", t: "Top 5 Most-Used Deployment Strategies", c: "ByteByteGo", w: "Animated comparison of big bang, rolling, blue/green, canary and feature toggles." }
    ],
    "aws-core": [
      { y: "g2JOHLHh4rI", t: "AWS VPC Beginner to Pro: Virtual Private Cloud Tutorial", c: "freeCodeCamp.org", w: "Builds VPCs, subnets, route tables, NAT and security groups by hand. This is the part of AWS interviews probe hardest." },
      { y: "yrvdUrq6pnE", t: "AWS VPC Tutorial: Public and Private Subnets, Routing Tables, Internet and NAT Gateway", c: "Cloud Guru", w: "A shorter build-along if the full VPC course is too long." }
    ],
    "aws-managed-services": [
      { y: "SOTamWNgDKc", t: "AWS Certified Cloud Practitioner Certification Course", c: "freeCodeCamp.org", w: "A broad tour of AWS services. It was made for an older exam version, so treat it as a service overview, not exam prep." }
    ],
    "terraform": [
      { y: "l5k1ai_GBDE", t: "Terraform Explained in 15 Minutes", c: "TechWorld with Nana", w: "The mental model first: providers, resources, state and the plan/apply loop." },
      { y: "SLB_c_ayRMo", t: "Terraform Course: Automate your AWS Cloud Infrastructure", c: "freeCodeCamp.org", w: "Follow along to build a VPC and EC2 web server on AWS with Terraform." }
    ],
    "ansible": [
      { y: "1id6ERvfozo", t: "What is Ansible: Ansible Playbook Explained", c: "TechWorld with Nana", w: "Inventory, playbooks, modules and idempotence explained with diagrams." }
    ],
    "k8s-architecture": [
      { y: "PziYflu8cB8", t: "Kubernetes Explained in 100 Seconds", c: "Fireship", w: "A fast recap to lock in the vocabulary." },
      { y: "TlHvYWVUZyc", t: "Kubernetes Explained in 6 Minutes: k8s Architecture", c: "ByteByteGo", w: "Animated control plane and node components. Great for the \"what happens when you kubectl apply\" question." },
      { y: "s_o8dwzRlu4", t: "Kubernetes Crash Course for Absolute Beginners", c: "TechWorld with Nana", w: "One hour covering Pods, Deployments, Services, ConfigMaps and Secrets with a demo app." }
    ],
    "k8s-networking-storage": [
      { y: "d6WC5n9G_sM", t: "Kubernetes Course: Full Beginners Tutorial", c: "freeCodeCamp.org", w: "Hands-on Services, Ingress and persistent volumes with a containerized app." }
    ],
    "k8s-production": [
      { y: "2T86xAtR6Fo", t: "Complete Kubernetes Course: From Beginner to Pro", c: "DevOps Directive", w: "The later chapters cover resource requests, probes, multi-environment setups and operating a cluster for real." }
    ],
    "helm-kustomize": [
      { y: "-ykwb1d0DXU", t: "What is Helm in Kubernetes? Helm and Helm Charts Explained", c: "TechWorld with Nana", w: "Charts, values, templating and releases in about 15 minutes." }
    ],
    "gitops-argocd": [
      { y: "MeU5_k9ssrs", t: "ArgoCD Tutorial for Beginners: GitOps CD for Kubernetes", c: "TechWorld with Nana", w: "Sets up Argo CD and an Application from scratch and shows a full sync from a Git push." }
    ],
    "observability": [
      { y: "h4Sl21AKiDg", t: "How Prometheus Monitoring Works: Prometheus Architecture Explained", c: "TechWorld with Nana", w: "The pull model, exporters, the time-series store and Alertmanager." },
      { y: "kAVBNgsrtik", t: "Prometheus and Grafana: Docker Compose Monitoring Tutorial", c: "Rayan Slim", w: "Run the stack locally with Docker Compose and build your first dashboard." },
      { y: "r8UvWSX3KA8", t: "OpenTelemetry Course: Understand Software Performance", c: "freeCodeCamp.org", w: "Instrument an app with traces and metrics using OpenTelemetry." }
    ],
    "sre-practice": [
      { y: "y2ILKr8kCJU", t: "Risk and Error Budgets", c: "Google Cloud Tech", w: "How error budgets turn reliability into a shared decision between product and ops." },
      { y: "n4y9dwinPBQ", t: "Incident Management", c: "Google Cloud Tech", w: "Incident roles (commander, ops, comms) and why they matter." },
      { y: "qgHWzQ2zcqQ", t: "Postmortem Culture at Google", c: "Conf42", w: "A Google SRE explains blameless postmortems in practice." }
    ],
    "troubleshooting-playbook": [
      { y: "ULitVDnqy8Y", t: "Troubleshooting Kubernetes Pods in CrashLoopBackOff, Pending and ImagePullBackOff", c: "TechyWithLorna", w: "Reproduces the three most common broken-pod states and fixes each one live." },
      { y: "WSCB-f4uyGk", t: "Stop Guessing Pod Errors: Debug Kubernetes in 4 Steps", c: "K4 Coding Academy", w: "A repeatable get, describe, logs --previous, events routine that matches the playbook." }
    ],
    "devsecops": [
      { y: "gLJdrXPn0ns", t: "DevSecOps Tutorial for Beginners: CI Pipeline with GitHub Actions and Docker Scout", c: "TechWorld with Nana", w: "Adds SAST and container scanning to a real GitHub Actions pipeline." }
    ],
    "scaling-resilience": [
      { y: "MjPRd_UWCS0", t: "Chaos Engineering: A Proactive Approach to System Resilience (re:Invent 2024)", c: "AWS Events", w: "How AWS teams run fault-injection experiments safely and what they learn." },
      { y: "qyzymLlj9ag", t: "Chaos Engineering: A Step Towards Resilience (Nora Jones)", c: "REdeploy Conference", w: "A talk on why chaos experiments find unknowns but don't create resilience on their own." }
    ],
    "finops-cost": [
      { y: "tBdG3ZYX34Y", t: "FinOps Explained: What It Is, Why It Matters, and How to Get Started", c: "Cloud with Alon", w: "The FinOps lifecycle (inform, optimize, operate) in plain terms." },
      { y: "gWDTRf_kGHI", t: "FinOps Explained in 5 Minutes", c: "Anglepoint", w: "The shortest possible recap." }
    ],
    "devops-interview-playbook": [
      { y: "W76h5tpwoW0", t: "DevOps Interview Guide 2026: Most Asked Questions and Answers", c: "Savinder Puri", w: "Practise against the questions while the video is paused, then compare answers." },
      { y: "CzGiZkXPRH4", t: "DevOps Engineer Interview Questions and Answers 2026: Real-Time Scenarios", c: "Hi-Tech Institution", w: "Scenario-style questions similar to the troubleshooting round." }
    ],
    "envoy-proxy": [
      { y: "R7Y1hFbnhlk", t: "What is Envoy Proxy?", c: "solo.io", w: "A short intro to what Envoy is and why it became the data plane for meshes and gateways." },
      { y: "KsO4pw4tEGA", t: "Envoy Series: Architecture Overview and Fundamentals, Part 1", c: "solo.io", w: "Listeners, filter chains, routes and clusters, the same model as the lesson, explained with diagrams." },
      { y: "D0cuv1AEftE", t: "Load Balancing and HTTP Routing with Envoy Proxy", c: "Nic Jackson", w: "Hands-on: writes an Envoy config for load balancing and path routing, close to the lab." }
    ],
    "service-mesh": [
      { y: "16fgzklcF7Y", t: "Istio and Service Mesh: Simply Explained in 15 Minutes", c: "TechWorld with Nana", w: "The clearest short explanation of why a mesh exists and how Istio's control and data planes work." },
      { y: "RIAe1EazB5M", t: "Everything You Need to Know About Service Mesh Explained (Demo)", c: "Cloud Champ", w: "Installs Istio and deploys the Bookinfo demo app with traffic management and mTLS." }
    ],
    "ebpf-cilium": [
      { y: "TJgxjVTZtfw", t: "Tutorial: Getting Started with eBPF (Liz Rice)", c: "The Linux Foundation", w: "Liz Rice writes eBPF programs live and explains maps, hooks and the verifier." },
      { y: "O-J6fhi9L1w", t: "What is the Cilium Project?", c: "Dev Interrupted", w: "How Cilium uses eBPF for Kubernetes networking, security and observability." },
      { y: "97cnqxWkUEQ", t: "Unleashing the Kernel with eBPF", c: "InfoQ", w: "A conference talk with demos on what eBPF makes possible, and why it is changing networking and security tools." }
    ],
    "gateway-api-traffic": [
      { y: "yWD_FGMJOCw", t: "What is Gateway API for Kubernetes? Find Out in Ten Minutes", c: "Cloud Native Skunkworks", w: "A quick tour of GatewayClass, Gateway and HTTPRoute and why they replace Ingress." },
      { y: "xaZ87iSvMAI", t: "Gateway API Explained: The Future of Kubernetes Networking", c: "KodeKloud", w: "Covers the role-based model and routing features with examples." },
      { y: "hqkPbW9RfD8", t: "The Kubernetes Gateway API: Concepts", c: "Google Open Source", w: "One of the API's maintainers explains the design decisions behind it." }
    ],
    "gitops-at-scale": [
      { y: "5u45lXmhgxA", t: "Full GitOps Tutorial: Getting Started with Flux CD", c: "Anais Urlichs", w: "Flux from scratch: sources, Kustomizations and HelmReleases. Compare it with what you know from Argo CD." },
      { y: "84Ky0aPbHvY", t: "Argo Rollouts: Canary Deployments Made Easy in Kubernetes", c: "DevOps & AI Toolkit", w: "Progressive delivery with automated canaries, explained by Viktor Farcic." },
      { y: "35Qimb_AZ8U", t: "GitOps with Argo CD and an Argo Rollouts Canary Release", c: "Geert Baeke", w: "Combines Argo CD and Rollouts the way you would in production." }
    ],
    "k8s-operators": [
      { y: "odP153inZUo", t: "Build Your Own Kubernetes Operators with Go and Kubebuilder: Full Course", c: "freeCodeCamp.org", w: "The full course. Build an operator end to end in Go." },
      { y: "_XUJ1HoinWA", t: "Everything You Need to Know About Kubebuilder", c: "Cloud Native Skunkworks", w: "Project layout, API scaffolding, code generation and validation in one go." },
      { y: "LLVoyXjYlYM", t: "Writing a Kubernetes Operator from Scratch Using Kubebuilder", c: "Civo", w: "A shorter live build if the full course is too long." }
    ],
    "internal-developer-platform": [
      { y: "_i57ezA9YH8", t: "Platform Engineering Is Not Just Backstage", c: "Platform Engineering", w: "Watch this first. It explains why a portal alone isn't a platform." },
      { y: "UyvZLDNKN8k", t: "Backstage Explained for Beginners", c: "IMESH", w: "Software catalog, plugins, TechDocs and the scaffolder explained." },
      { y: "ng1aS7uSZJ8", t: "Crossplane for Platform Engineers", c: "KCDCzechSlovak", w: "How Crossplane compositions give developers self-service infrastructure through Kubernetes APIs." }
    ],
    "gpu-ml-infra": [
      { y: "kH63PGZsDY4", t: "Serving AI Models at Scale with vLLM", c: "Google Cloud Tech", w: "Why vLLM is fast, and what serving LLMs at scale needs from the platform." },
      { y: "dPm1h_3dGls", t: "KServe Explained: Deploying LLMs with Kubernetes and vLLM", c: "arconsis", w: "Model serving on Kubernetes with KServe and vLLM, including GPU resource management." },
      { y: "EyXzfnAxCdA", t: "End-to-End Production-Grade LLM Serving with vLLM on Azure AKS", c: "Sunny Savita", w: "A full build with Terraform and the NVIDIA GPU Operator, if you have cloud GPU credits." }
    ],
    "portfolio-projects": [
      { y: "6weN90XdDvU", t: "DevOps Project with Resume and Interview Preparation", c: "Abhishek Veeramalla", w: "Shows how a single project becomes CV bullet points and interview stories." },
      { y: "9hZcweB9NuA", t: "I Reviewed 100 DevOps Resumes and Found 9 Common Mistakes", c: "Abhishek Veeramalla", w: "Check how you describe your projects against these mistakes." }
    ]
  }
};
