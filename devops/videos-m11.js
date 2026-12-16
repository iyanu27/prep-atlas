// Module 11 videos. Every ID below was checked against YouTube's oEmbed endpoint on 2026-12-16.
(function (V) {
  V.modules.m11 = [
    { y: "BFY8-NtfBdM", t: "DevOps Engineer to AI DevOps Engineer in 7 Steps | Proven roadmap", c: "Abhishek.Veeramalla", w: "A roadmap that places MLOps, agents and MCP in the order a working DevOps engineer would pick them up, which matches how this module is laid out." },
    { y: "QQ4UyZNXof8", t: "How AI is Changing DevOps Careers | What You Need to Know", c: "TechWorld with Nana", w: "A wider look at which DevOps tasks AI is changing and which skills stay valuable, useful context for interview conversations about AI." }
  ];
  Object.assign(V.lessons, {
    "python-for-platform": [
      { y: "AMdG7IjgSPM", t: "Python Tutorial: UV - A Faster, All-in-One Package Manager to Replace Pip and Venv", c: "Corey Schafer", w: "A careful walkthrough of uv projects, lockfiles and tool installs, so the uv commands in the lesson become habit." },
      { y: "zsA9h_Sc4kQ", t: "Building Kubernetes Operators with Python and Kopf by Sam Bishop", c: "Python New Zealand", w: "A conference talk that builds a kopf operator step by step, showing handlers, retries and status in practice." },
      { y: "Qb9s3UiMSTA", t: "Asyncio in Python - Full Tutorial", c: "Tech With Tim", w: "Covers event loops, tasks, gather and semaphores in more depth than the lesson, which helps before you fan out hundreds of API calls." }
    ],
    "mlops-pipelines": [
      { y: "biqYkVf-a7Y", t: "MLOps Explained - What It Is, Why You Need It and How It Works", c: "TechWorld with Nana", w: "A clear overview of the ML lifecycle and the roles around it that reinforces why models need their own CI/CD." },
      { y: "4FgAKzM_uYM", t: "MLFlow Crash Course: MLOps in Python", c: "NeuralNine", w: "Hands-on MLflow tracking, logging and registry usage that pairs well with the lab before you script the evaluation gate." },
      { y: "5iOQcGfcZe4", t: "KubeFlow Pipelines Zero to Hero with a Realtime MLOps Project", c: "Abhishek.Veeramalla", w: "Builds and runs a Kubeflow pipeline on Kubernetes, showing what the orchestration section describes." }
    ],
    "agentic-ai-for-ops": [
      { y: "k3lS_wRNruA", t: "AI Agents Explained for DevOps & Platform Engineers", c: "That DevOps Guy", w: "Explains agents from a platform engineer's point of view, with the model, tools and loop framing used in this lesson." },
      { y: "jrHRe9lSqqA", t: "What Is a Prompt Injection Attack?", c: "IBM Technology", w: "A short, clear explanation of direct and indirect prompt injection, the main risk to plan for when agents read logs and tickets." },
      { y: "vuBvf7ZRKTA", t: "How to evaluate agents in practice", c: "Google Cloud Tech", w: "Practical ways to evaluate agent trajectories and final answers, which builds on the golden task and regression eval ideas." }
    ],
    "mcp-servers": [
      { y: "eur8dUO9mvE", t: "What is MCP? Integrate AI Agents with Databases & APIs", c: "IBM Technology", w: "A four-minute recap of hosts, clients and servers to lock in the architecture before building one." },
      { y: "DosHnyq78xY", t: "Intro to MCP Servers – Model Context Protocol with Python Course", c: "freeCodeCamp.org", w: "A longer Python build-along; it predates SDK v2, so read FastMCP as MCPServer when you follow it." },
      { y: "gYXLRMycVMk", t: "MCP Security Fundamentals Course", c: "freeCodeCamp.org", w: "A recent course on MCP attack classes and defences that goes deeper on tool poisoning, injection and auth than the lesson can." }
    ]
  });
})(window.DEVOPS_VIDEOS);
