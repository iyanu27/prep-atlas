window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  id: "m1",
  order: 1,
  title: "Foundations",
  blurb: "The ground floor every DevOps, SRE and platform interview assumes: what the roles actually do, plus Linux, shell, networking, Git and Python automation. Get these solid and every later topic (containers, Kubernetes, cloud, CI/CD) becomes easier to learn and to debug.",
  lessons: [
    {
      id: "devops-sre-roles",
      title: "DevOps, SRE and platform engineering: what they are",
      mins: 45,
      summary: "You will be able to explain DevOps as a culture and a set of practices, not a job title, and describe how SRE and platform engineering put it into practice. You will know the CALMS model and the DORA metrics, and you will know what each kind of interview is really testing.",
      sections: [
        {
          h: "DevOps is a way of working, not a team you hire",
          p: [
            "DevOps started as a reaction to a familiar split. Developers were rewarded for shipping change, operations was rewarded for stability, and the wall between them turned every release into a fight. DevOps says the same people who build a service share responsibility for running it, and that the path from commit to production should be automated, fast and safe.",
            "In practice that means small batches, fast feedback, automated tests and deployments, shared on-call, and blameless learning from failure. A company can have a team called DevOps and still not do any of this. An interviewer who asks what DevOps means wants to hear about flow, feedback and shared ownership, not a list of tools."
          ]
        },
        {
          h: "CALMS: a checklist for judging whether DevOps is real",
          p: [
            "CALMS is a simple model for the parts of a DevOps transformation. It is useful in interviews because it lets you assess an organisation in a structured way. Tools only show up in one of the five letters, which is the point."
          ],
          list: [
            "Culture: shared ownership, blameless postmortems, psychological safety, people allowed to say no to unsafe changes.",
            "Automation: build, test, deploy, infrastructure and recovery done by pipelines and code, not by hand.",
            "Lean: small batches, limit work in progress, remove waiting and hand-offs, value stream thinking.",
            "Measurement: you track delivery and reliability with data (DORA metrics, SLOs), not opinions.",
            "Sharing: knowledge, tooling and incident learnings flow between teams; runbooks and docs are kept current."
          ]
        },
        {
          h: "DORA metrics: measure throughput and stability together",
          p: [
            "The DORA research programme found that a small set of metrics predicts software delivery performance. Two measure throughput and two measure stability. The key finding is that elite teams are good at both at once: speed and stability are not a trade-off when you ship small changes with good automation.",
            "Recent DORA reports renamed time to restore as failed deployment recovery time and added rework rate (unplanned deployments made to fix production issues). Know the four classic metrics cold and mention the newer ones if asked. Never use these metrics to rank individuals; they describe a team and its system, and gaming them destroys their value."
          ],
          list: [
            "Deployment frequency: how often you successfully release to production.",
            "Lead time for changes: time from commit to running in production.",
            "Change failure rate: share of deployments that cause a failure needing remediation.",
            "Failed deployment recovery time (formerly MTTR / time to restore): how fast you recover from a bad change."
          ]
        },
        {
          h: "SRE: operations treated as a software problem",
          p: [
            "Site Reliability Engineering came out of Google and is one concrete way to implement DevOps. SREs define reliability targets with numbers and use engineering to meet them. An SLI is a measurement (for example the share of HTTP requests that succeed in under 300 ms). An SLO is the target for that SLI (99.9 percent over 30 days). An SLA is a contract with customers, usually looser than the SLO, with money attached.",
            "The error budget is 100 percent minus the SLO. If the budget is healthy, teams ship faster. If it is spent, they slow down and invest in reliability. This turns the old dev versus ops argument into a shared, data-driven rule. SRE also caps toil, the manual, repetitive, automatable work, so engineers keep time for projects that remove it."
          ]
        },
        {
          h: "Platform engineering: a paved road as a product",
          p: [
            "As companies grow, asking every product team to master Kubernetes, Terraform, CI, secrets and observability does not scale. Platform engineering builds an internal developer platform: self-service templates, golden paths, pipelines and guardrails that let product teams ship safely without becoming infrastructure experts.",
            "The key mindset is treating the platform as a product. Developers are your customers, you measure adoption and satisfaction, and you avoid forcing a platform nobody wants. A common failure mode is building a portal or abstraction that hides too much, so teams get stuck the moment they need something slightly off the golden path."
          ]
        },
        {
          h: "How the roles differ and what interviews test",
          p: [
            "A DevOps engineer title often means CI/CD, cloud infrastructure and automation. An SRE role leans on production reliability: on-call, incident response, SLOs, capacity, performance and debugging under pressure. A platform engineer builds internal products for developers: APIs, templates, Kubernetes platforms and self-service tooling. Real job ads blur these lines, so read the responsibilities, not the title.",
            "Interviews usually mix four things: fundamentals (Linux, networking, a scripting language), hands-on tooling (containers, Kubernetes, Terraform, CI), troubleshooting scenarios where you talk through a broken system, and system design for infrastructure. Behavioural rounds probe incidents you handled and how you influenced other teams. Across all of them, interviewers reward a calm, structured approach and honest trade-offs over memorised trivia."
          ]
        }
      ],
      cheats: [
        ["CALMS", "Culture, Automation, Lean, Measurement, Sharing: the five parts of a DevOps adoption"],
        ["Deployment frequency", "How often a team successfully releases to production"],
        ["Lead time for changes", "Commit to running in production"],
        ["Change failure rate", "Percent of deployments that cause a failure needing a fix or rollback"],
        ["Failed deployment recovery time", "How quickly service is restored after a bad change (formerly MTTR)"],
        ["SLI", "A measured indicator of service health, such as success rate or latency"],
        ["SLO", "Internal target for an SLI over a window, such as 99.9 percent over 30 days"],
        ["SLA", "External contract with penalties; should be looser than the SLO"],
        ["Error budget", "1 minus the SLO; the amount of unreliability you are allowed to spend"],
        ["Toil", "Manual, repetitive, automatable work that scales with load and has no lasting value"],
        ["Golden path", "The supported, paved way to build and ship a service on a platform"],
        ["Blameless postmortem", "Incident review focused on systems and causes, not on punishing people"]
      ],
      lab: {
        goal: "Compute DORA metrics and an error budget for a real or sample repository so the numbers stop being abstract.",
        steps: [
          "Pick any Git repository you have locally that uses tags for releases, or create one with git init and make 10 commits with 3 tags (git tag v0.1.0, v0.2.0, v0.3.0).",
          "List release dates with: git for-each-ref --sort=creatordate --format='%(creatordate:short) %(refname:short)' refs/tags",
          "Estimate deployment frequency by dividing the number of tags by the number of weeks covered.",
          "Estimate lead time: for the commits in the last release run git log --format='%h %ci' v0.2.0..v0.3.0 and compare each commit time to the tag time.",
          "Pick an SLO of 99.9 percent over 30 days and calculate the error budget in minutes (30 x 24 x 60 x 0.001).",
          "Write a short note: which metric would you improve first and what practice (smaller PRs, automated tests, faster pipeline) would move it."
        ],
        check: "You have a deployment frequency, a rough lead time, and an error budget of about 43.2 minutes per 30 days for a 99.9 percent SLO, and you can explain what would change each number."
      },
      interview: [
        {
          q: "What does DevOps mean to you?",
          a: "DevOps is a culture and set of practices where the people who build software also share responsibility for running it, with automation and fast feedback making that safe. Concretely it means small batches, CI/CD, infrastructure as code, monitoring, shared on-call and blameless reviews. I would measure it with DORA metrics rather than by which tools are installed. The trade-off is that it requires investment up front in automation and a cultural shift, which is harder than buying a tool."
        },
        {
          q: "What is the difference between SLI, SLO and SLA?",
          a: "An SLI is the measurement, for example the ratio of successful requests to total requests. An SLO is the internal target for that SLI over a time window, for example 99.9 percent over 28 days. An SLA is an external promise to customers with consequences such as credits, and it should be looser than the SLO so you get warning before you breach it. Picking SLIs that reflect what users feel, rather than CPU usage, is the hard and important part."
        },
        {
          q: "How would you use an error budget in practice?",
          a: "The error budget is the allowed unreliability, 1 minus the SLO. While budget remains, the team can ship features and take reasonable risks. If a burn-rate alert fires or the budget is exhausted, the agreed policy kicks in: freeze risky launches, prioritise reliability work, and review the incidents that spent it. The value is that it gives product and engineering a shared, pre-agreed rule instead of arguing case by case. It only works if leadership actually honours the policy."
        },
        {
          q: "How is SRE different from DevOps and from platform engineering?",
          a: "DevOps is the broad philosophy. SRE is one specific implementation focused on production reliability, with SLOs, error budgets, toil limits and engineering-driven operations. Platform engineering focuses on building internal self-service products so product teams can follow DevOps practices without each becoming infrastructure experts. In many companies one person does parts of all three, so I look at what problems the role owns rather than the title."
        },
        {
          q: "Speed or stability: which do you prioritise?",
          a: "The DORA research shows that is mostly a false choice. Teams that deploy small changes frequently also tend to have lower change failure rates and faster recovery, because each change is easier to test, review and roll back. Where there is real tension, I let the error budget decide. If we are within budget we keep shipping; if not, we slow down and fix reliability first."
        }
      ],
      quiz: [
        {
          q: "Which of these is NOT one of the four classic DORA metrics?",
          options: ["Deployment frequency", "Lead time for changes", "Code coverage percentage", "Change failure rate"],
          answer: 2,
          why: "The four classic metrics are deployment frequency, lead time for changes, change failure rate and time to restore (now failed deployment recovery time). Code coverage is a code quality signal, not a delivery performance metric."
        },
        {
          q: "A service has a 99.95 percent availability SLO over 30 days. Roughly how much downtime is in its error budget?",
          options: ["About 4.3 minutes", "About 21.6 minutes", "About 43.2 minutes", "About 7.2 hours"],
          answer: 1,
          why: "30 days is 43,200 minutes, and 0.05 percent of that is 21.6 minutes. 43.2 minutes would be a 99.9 percent SLO, and 4.3 minutes would be 99.99 percent."
        },
        {
          q: "In CALMS, what does the L stand for?",
          options: ["Lean", "Logging", "Load balancing", "Leadership"],
          answer: 0,
          why: "L is Lean: small batches, limiting work in progress, removing waste and hand-offs. Logging and load balancing are tools or techniques, and leadership is part of culture rather than its own letter."
        },
        {
          q: "Why should an SLA usually be looser than the matching SLO?",
          options: ["Because SLAs are measured with different tools", "So customers get a better deal", "Because SLOs only apply to internal services", "So you breach your internal target, and react, before you breach the contract"],
          answer: 3,
          why: "The SLO acts as an early warning. If you miss it you still have room to fix things before the SLA, which carries financial penalties, is breached. The other options are not the reason."
        }
      ]
    },
    {
      id: "linux-essentials",
      title: "Linux essentials for operators",
      mins: 120,
      summary: "You will be able to find out what a Linux box is doing and why: which processes are running, what is eating CPU, memory or disk, which ports are open, and what a service logged. You will manage services with systemd, reason about permissions and users, and use /proc when the usual tools are missing.",
      sections: [
        {
          h: "Processes and signals: how you control running programs",
          p: [
            "Every running program is a process with a PID, a parent (PPID), an owner, and a state. Use ps aux or ps -ef for a snapshot, and pstree or ps --forest to see parent and child relationships. Zombie processes (state Z) have exited but their parent has not collected their exit status; you fix them by fixing or restarting the parent, not by killing the zombie.",
            "Signals are how you ask a process to do something. SIGTERM (15) asks it to shut down cleanly and is what kill sends by default. SIGKILL (9) cannot be caught and stops it immediately, with no cleanup, so it is the last resort. SIGHUP (1) traditionally tells daemons to reload config, and SIGINT (2) is what Ctrl+C sends. Containers and systemd both send SIGTERM first and SIGKILL after a timeout, so your apps must handle SIGTERM to shut down gracefully."
          ],
          code: {
            lang: "bash",
            src: [
              "# Find processes by name and show full command lines",
              "pgrep -af nginx",
              "ps -eo pid,ppid,user,%cpu,%mem,stat,cmd --sort=-%cpu | head",
              "",
              "# Ask nicely, wait, then force only if needed",
              "kill -TERM 4321",
              "sleep 10; kill -0 4321 2>/dev/null && kill -KILL 4321",
              "",
              "# Send SIGHUP to reload a daemon's config",
              "kill -HUP $(pgrep -o nginx)"
            ]
          }
        },
        {
          h: "systemd and journalctl: running and inspecting services",
          p: [
            "Most modern distributions use systemd as PID 1. It starts services from unit files, restarts them when they crash, orders them by dependencies, and collects their logs in the journal. A unit file lives in /etc/systemd/system for your own services; never edit the vendor copies in /usr/lib/systemd/system, use systemctl edit to create an override instead.",
            "When a service misbehaves, the first two commands are systemctl status NAME and journalctl -u NAME. Status shows whether it is active, its main PID, recent log lines and the last exit code. After changing a unit file run systemctl daemon-reload, or systemd will keep using the old definition."
          ],
          code: {
            lang: "ini",
            src: [
              "# /etc/systemd/system/myapp.service",
              "[Unit]",
              "Description=My app",
              "After=network-online.target",
              "Wants=network-online.target",
              "",
              "[Service]",
              "User=myapp",
              "ExecStart=/opt/myapp/bin/server --port 8080",
              "Restart=on-failure",
              "RestartSec=5",
              "Environment=LOG_LEVEL=info",
              "# Basic hardening",
              "NoNewPrivileges=true",
              "ProtectSystem=strict",
              "ReadWritePaths=/var/lib/myapp",
              "",
              "[Install]",
              "WantedBy=multi-user.target"
            ]
          }
        },
        {
          h: "Filesystems, permissions and users",
          p: [
            "Everything is a file, and every file has an owner, a group and permission bits for user, group and others: read (4), write (2), execute (1). On a directory, execute means you can enter it and read means you can list it. chmod 640 gives the owner read and write, the group read, and others nothing. umask sets the default bits removed from new files, which is why new files are often 644.",
            "Special bits matter in interviews. setuid on an executable runs it as the file owner (that is how passwd can edit /etc/shadow). The sticky bit on /tmp stops users deleting each other's files. Run services as dedicated unprivileged users, give admins sudo rather than sharing root, and check /etc/passwd, /etc/group and id USER to see who belongs where.",
            "Disk problems come in two kinds. df -h shows block usage per filesystem and df -i shows inodes; you can run out of inodes with plenty of space left if something creates millions of tiny files. If df says full but du cannot find the files, a process is probably holding a deleted file open; lsof +L1 lists those, and restarting the process frees the space."
          ]
        },
        {
          h: "Inspecting resources: CPU, memory, disk, network",
          p: [
            "Start broad, then narrow. uptime shows load average over 1, 5 and 15 minutes: the number of processes running or waiting, including those stuck in uninterruptible IO wait, so high load with low CPU often means slow disks or NFS. top or htop shows per-process CPU and memory, and the wa value in top shows time spent waiting on IO.",
            "free -h confuses people. Linux uses spare memory as page cache, so the used column looks scary. Look at the available column: that is what applications can actually get. If available is low and the kernel log shows the OOM killer, a process was killed for memory; check with journalctl -k or dmesg."
          ],
          code: {
            lang: "bash",
            src: [
              "uptime                     # load averages",
              "top -o %MEM                # sort by memory (htop is friendlier)",
              "free -h                    # read the 'available' column",
              "vmstat 1 5                 # run queue, swap, io wait every second",
              "iostat -xz 1               # per-disk utilisation (sysstat package)",
              "df -h; df -i               # space and inodes per filesystem",
              "du -xh --max-depth=1 /var | sort -h   # what is big under /var",
              "ss -tulpn                  # listening TCP/UDP sockets and owning process",
              "lsof -i :8080              # who has port 8080 open",
              "lsof +L1                   # deleted files still held open",
              "journalctl -k | grep -i oom   # OOM killer events"
            ]
          }
        },
        {
          h: "/proc: the kernel's live view, always available",
          p: [
            "/proc is a virtual filesystem the kernel generates on demand. Tools like ps, top and free just read it. When you are inside a minimal container with none of those tools, you can still read /proc directly.",
            "Useful entries: /proc/PID/status (state, memory, threads), /proc/PID/cmdline and /proc/PID/environ (null separated, pipe through tr to read them), /proc/PID/fd (open file descriptors, handy for leak hunting), /proc/PID/limits (ulimits like max open files), /proc/meminfo, /proc/loadavg and /proc/cpuinfo. /proc/sys holds tunable kernel parameters, which you change persistently with sysctl and files in /etc/sysctl.d."
          ],
          code: {
            lang: "bash",
            src: [
              "PID=$(pgrep -o myapp)",
              "grep -E 'State|VmRSS|Threads' /proc/$PID/status",
              "tr '\\0' ' ' < /proc/$PID/cmdline; echo",
              "ls /proc/$PID/fd | wc -l          # open file descriptors",
              "grep 'open files' /proc/$PID/limits",
              "cat /proc/loadavg",
              "sysctl net.core.somaxconn         # read a kernel tunable"
            ]
          }
        },
        {
          h: "Packages and a repeatable triage routine",
          p: [
            "Know both package families. Debian and Ubuntu use apt (apt update, apt install, dpkg -L to list a package's files). RHEL, Rocky, Alma and Fedora use dnf (dnf install, rpm -qf FILE to find which package owns a file). Pin versions in automation, and prefer configuration management or images over hand-installed packages so servers stay reproducible.",
            "In an interview troubleshooting question, narrate a routine: check load and uptime, then CPU and memory, then disk space and IO, then network and listening ports, then the service status and its logs, then recent changes. This is a version of the USE method (utilisation, saturation, errors per resource). A calm checklist beats guessing."
          ]
        }
      ],
      cheats: [
        ["ps -ef / ps aux", "Snapshot of all processes"],
        ["kill -TERM PID / kill -9 PID", "Graceful stop versus forced, uncatchable kill"],
        ["systemctl status|restart|enable NAME", "Inspect, restart, or enable a service at boot"],
        ["systemctl daemon-reload", "Reload unit files after editing them"],
        ["journalctl -u NAME -f --since '10 min ago'", "Follow a service's logs from a point in time"],
        ["free -h", "Memory; trust the available column, not used"],
        ["df -h / df -i", "Disk space and inode usage per filesystem"],
        ["du -xh --max-depth=1 DIR | sort -h", "Find what is using space, staying on one filesystem"],
        ["ss -tulpn", "Listening sockets with owning processes"],
        ["lsof +L1", "Deleted files still held open (df full, du not)"],
        ["chmod 640 / chown user:group", "Set permission bits and ownership"],
        ["/proc/PID/status, /proc/meminfo", "Raw process and memory data from the kernel"]
      ],
      lab: {
        goal: "Run a small service under systemd in a local VM, then break it and diagnose it with the standard tools.",
        steps: [
          "Start an Ubuntu VM with systemd, for example: multipass launch --name lab 24.04, then multipass shell lab. (A Lima or Vagrant VM also works; plain Docker containers usually do not run systemd.)",
          "Create a user and a service: sudo useradd --system --no-create-home web, then write /etc/systemd/system/web.service with User=web and ExecStart=/usr/bin/python3 -m http.server 8080 --directory /tmp, and Restart=on-failure.",
          "Run sudo systemctl daemon-reload, sudo systemctl enable --now web, then confirm with systemctl status web, ss -tlnp | grep 8080 and curl -I localhost:8080.",
          "Kill it with sudo kill -9 $(systemctl show -p MainPID --value web) and watch journalctl -u web -f show systemd restarting it after 5 seconds.",
          "Fill a disk with a deleted-but-open file: python3 -c \"import time; f=open('/tmp/big','wb'); f.write(b'0'*500_000_000); f.flush(); time.sleep(600)\" in another shell, then rm /tmp/big. Compare df -h / with du -sh /tmp and find the culprit with sudo lsof +L1.",
          "Read the same process data from /proc: cat /proc/$(pgrep -f http.server)/status and count its open files in /proc/PID/fd."
        ],
        check: "The service restarts on its own after a SIGKILL, you can show its logs with journalctl, and you can explain why df and du disagreed and how lsof +L1 found the held-open file."
      },
      interview: [
        {
          q: "df says the disk is 100 percent full but du only finds 40 percent used. What is going on?",
          a: "The most common cause is a file that was deleted while a process still has it open, often a log file removed by hand instead of rotated. The directory entry is gone, so du cannot see it, but the blocks are not freed until the last file handle closes. I would run lsof +L1 to find the process and then restart or signal it to reopen its logs; as a quick fix you can truncate it through /proc/PID/fd. Other causes are files hidden under a mount point and reserved blocks, and I would also check df -i in case inodes rather than blocks are exhausted."
        },
        {
          q: "What is the difference between SIGTERM and SIGKILL, and why does it matter for deployments?",
          a: "SIGTERM is a request to terminate that a process can catch, so it can finish in-flight requests, flush buffers and close connections. SIGKILL is handled by the kernel and cannot be caught, so the process stops instantly with no cleanup. Kubernetes and systemd send SIGTERM, wait a grace period, then SIGKILL. If an app ignores SIGTERM, or runs under a shell wrapper that does not forward signals, every deploy drops requests and may corrupt state."
        },
        {
          q: "Load average is 20 on an 8-core box but CPU usage is low. What do you check?",
          a: "Linux load average counts processes that are runnable plus those in uninterruptible sleep, which is usually disk or network filesystem IO. So high load with idle CPU points to IO. I would check the wa value in top, iostat -xz 1 for a saturated disk, and look for processes in D state with ps -eo stat,pid,cmd | grep '^D'. An NFS mount that has hung is a classic cause."
        },
        {
          q: "free shows only 200 MB free on a 16 GB server. Is that a problem?",
          a: "Not by itself. Linux uses otherwise idle memory for page cache, which it gives back when applications need it. The number that matters is available, which estimates how much can be allocated without swapping. I would worry if available is low, swap usage is climbing, or the kernel log shows OOM killer activity."
        },
        {
          q: "How would you run a new internal service on a Linux VM properly?",
          a: "I would package or deploy it to a fixed path, create a dedicated system user with no login shell, and write a systemd unit with Restart=on-failure, a sensible RestartSec, and hardening options like NoNewPrivileges and ProtectSystem. Logs go to stdout so the journal captures them, and configuration comes from an environment file or a config path owned by root. Then I enable it at boot, and ideally all of this is done by configuration management or baked into an image rather than by hand."
        }
      ],
      quiz: [
        {
          q: "Which signal cannot be caught or ignored by a process?",
          options: ["SIGTERM", "SIGHUP", "SIGINT", "SIGKILL"],
          answer: 3,
          why: "SIGKILL (9) is handled by the kernel and always terminates the process. SIGTERM, SIGHUP and SIGINT can all be caught and handled by the application."
        },
        {
          q: "You edited /etc/systemd/system/app.service. What must you run before restarting the service picks up the change?",
          options: ["systemctl reset-failed", "systemctl daemon-reload", "journalctl --rotate", "systemctl enable app"],
          answer: 1,
          why: "daemon-reload makes systemd re-read unit files. reset-failed only clears failed state, journalctl --rotate rotates logs, and enable only sets up start at boot."
        },
        {
          q: "A file has permissions -rw-r-----. What is its octal mode?",
          options: ["640", "644", "750", "604"],
          answer: 0,
          why: "Owner rw is 4+2=6, group r is 4, others nothing is 0, giving 640. 644 would give others read access too."
        },
        {
          q: "Which command best shows which process is listening on TCP port 443?",
          options: ["df -h", "free -h", "ss -tlnp", "uptime"],
          answer: 2,
          why: "ss -tlnp lists listening TCP sockets numerically with the owning process. The other commands show disk, memory and load."
        }
      ]
    },
    {
      id: "bash-scripting",
      title: "Shell and Bash scripting that does not bite",
      mins: 100,
      summary: "You will be able to chain commands with pipes and redirection, slice text and JSON with grep, sed, awk and jq, and write Bash scripts that fail loudly, clean up after themselves and are safe to run from cron. You will also know when a task has outgrown Bash.",
      sections: [
        {
          h: "Pipes, redirection and exit codes",
          p: [
            "Every command reads stdin, writes stdout and writes errors to stderr, and finishes with an exit code where 0 means success. A pipe connects one command's stdout to the next command's stdin. Redirection sends streams to files: > overwrites, >> appends, 2> redirects stderr, and 2>&1 points stderr at wherever stdout currently goes, so order matters.",
            "Exit codes drive control flow. cmd1 && cmd2 runs cmd2 only if cmd1 succeeded, and cmd1 || cmd2 runs cmd2 only on failure. By default a pipeline's exit code is that of its last command, which hides failures earlier in the pipe; that is why pipefail exists."
          ],
          code: {
            lang: "bash",
            src: [
              "# stdout and stderr to the same file (order matters)",
              "./build.sh > build.log 2>&1",
              "",
              "# Discard errors only",
              "find / -name '*.conf' 2>/dev/null",
              "",
              "# Show output and save it",
              "kubectl get pods -A | tee pods.txt",
              "",
              "# Here-string and here-doc",
              "grep -c ERROR <<< \"$LOG_LINE\"",
              "cat > /tmp/config.yaml <<'EOF'",
              "level: info",
              "EOF",
              "",
              "# Exit code of the last command",
              "curl -fsS https://example.com > /dev/null; echo \"exit=$?\""
            ]
          }
        },
        {
          h: "Text tools: grep, sed, awk, sort, uniq, jq",
          p: [
            "Most log and config work is filtering and reshaping text. grep finds lines, sed edits streams, awk splits lines into fields and does small calculations, sort and uniq count things, and jq does the same for JSON. Combining them in a pipeline answers questions like which IPs hit us most in the last hour in a single line.",
            "Learn a few patterns well rather than every flag. Use grep -E for extended regex, grep -v to invert and -r to search directories. Use sed -i carefully, and on macOS remember BSD sed needs sed -i '' for in-place edits. For JSON from APIs and tools like kubectl or the AWS CLI, always reach for jq instead of grep."
          ],
          code: {
            lang: "bash",
            src: [
              "# Top 10 client IPs in an nginx access log",
              "awk '{print $1}' access.log | sort | uniq -c | sort -rn | head",
              "",
              "# Count HTTP 5xx responses (status is field 9 in combined format)",
              "awk '$9 ~ /^5/ {n++} END {print n+0}' access.log",
              "",
              "# Replace a value in place, keeping a backup",
              "sed -i.bak 's/^LOG_LEVEL=.*/LOG_LEVEL=debug/' app.env",
              "",
              "# Lines with ERROR or WARN, ignoring health checks",
              "grep -E 'ERROR|WARN' app.log | grep -v '/healthz'",
              "",
              "# Names of pods that are not Running",
              "kubectl get pods -o json | jq -r '.items[] | select(.status.phase != \"Running\") | .metadata.name'",
              "",
              "# AWS: instance IDs and their Name tag",
              "aws ec2 describe-instances | jq -r '.Reservations[].Instances[] | [.InstanceId, (.Tags // [] | map(select(.Key==\"Name\"))[0].Value)] | @tsv'"
            ]
          }
        },
        {
          h: "Strict mode: set -euo pipefail and its limits",
          p: [
            "By default Bash keeps going after a command fails, treats unset variables as empty strings, and ignores failures inside pipelines. Each of those has deleted real production data. set -e exits on an unhandled error, set -u errors on unset variables, and set -o pipefail makes a pipeline fail if any stage fails.",
            "Strict mode is a safety net, not a guarantee. set -e is ignored inside conditions (if, while, && and || chains) and in some function contexts, and commands whose failure is expected need an explicit || true. Combine strict mode with quoting every variable expansion, and run shellcheck on every script; it catches most of the classic mistakes before they run."
          ],
          list: [
            "Always quote expansions: \"$var\", \"$@\", \"$(cmd)\". Unquoted variables split on spaces and expand globs.",
            "Use ${VAR:?message} to fail fast with a clear error when a required variable is missing.",
            "Use [[ ]] for tests in Bash; it avoids many quoting traps of [ ].",
            "Never write rm -rf \"$DIR/\" without first checking DIR is non-empty; ${DIR:?} does that for you.",
            "Prefer $(cmd) over the old backtick form; it nests and reads cleanly."
          ]
        },
        {
          h: "Functions, arguments, traps and temp files",
          p: [
            "Structure scripts like small programs: a usage function, argument parsing, a main function, and local variables inside functions. Use getopts for short flags or a simple while/case loop for long ones. Send logs to stderr so stdout stays clean for data other tools may pipe.",
            "trap lets you run cleanup when the script exits for any reason, including errors under set -e and Ctrl+C. Pair it with mktemp so temporary files are unique and always removed. This one pattern prevents leftover lock files, half-written outputs and leaked temp directories."
          ],
          code: {
            lang: "bash",
            src: [
              "#!/usr/bin/env bash",
              "set -euo pipefail",
              "",
              "log() { printf '%s %s\\n' \"$(date -u +%FT%TZ)\" \"$*\" >&2; }",
              "usage() { echo \"usage: $0 -s SOURCE_DIR -b BUCKET [-n]\" >&2; exit 2; }",
              "",
              "DRY_RUN=false",
              "while getopts 's:b:n' opt; do",
              "  case $opt in",
              "    s) SRC=$OPTARG ;;",
              "    b) BUCKET=$OPTARG ;;",
              "    n) DRY_RUN=true ;;",
              "    *) usage ;;",
              "  esac",
              "done",
              ": \"${SRC:?missing -s}\" \"${BUCKET:?missing -b}\"",
              "",
              "WORK=$(mktemp -d)",
              "trap 'rc=$?; rm -rf \"$WORK\"; log \"exit $rc\"' EXIT",
              "",
              "main() {",
              "  local archive=\"$WORK/backup-$(date +%F).tar.gz\"",
              "  tar -czf \"$archive\" -C \"$SRC\" .",
              "  if $DRY_RUN; then log \"would upload $archive\"; return; fi",
              "  aws s3 cp \"$archive\" \"s3://$BUCKET/\"",
              "  log \"uploaded $(basename \"$archive\")\"",
              "}",
              "main"
            ]
          }
        },
        {
          h: "cron and scheduled scripts",
          p: [
            "cron runs commands on a schedule using five fields: minute, hour, day of month, month, day of week. The classic surprise is the environment. cron uses a minimal PATH and no login profile, so a script that works in your shell fails silently at 3 a.m. Use absolute paths, set PATH at the top of the script, and redirect output to a log or to the journal.",
            "Guard against overlapping runs with flock, so a slow job does not start a second copy on top of itself. Make jobs idempotent so a retry or a double run is harmless. On systemd hosts, systemd timers are often a better choice: they log to the journal, can catch up missed runs with Persistent=true, and can add randomised delay. In Kubernetes the equivalent is a CronJob with concurrencyPolicy: Forbid."
          ],
          code: {
            lang: "bash",
            src: [
              "# crontab -e : run at 02:30 every day, no overlap, log output",
              "30 2 * * * /usr/bin/flock -n /run/lock/backup.lock /opt/scripts/backup.sh -s /srv/data -b my-backups >> /var/log/backup.log 2>&1",
              "",
              "# Every 5 minutes on weekdays",
              "*/5 * * * 1-5 /opt/scripts/healthcheck.sh"
            ]
          }
        },
        {
          h: "When Bash is the wrong tool",
          p: [
            "Bash is excellent glue: calling other tools, moving files, short automation in CI steps and entrypoints. It is poor at data structures, error handling across many steps, JSON or YAML beyond jq one-liners, unit testing, and anything you want to maintain for years.",
            "A practical rule: once a script passes about 100 lines, needs real data structures, calls HTTP APIs repeatedly or needs tests, rewrite it in Python or Go. Saying this in an interview shows judgement, which matters more than knowing every Bash trick."
          ]
        }
      ],
      cheats: [
        ["cmd > f 2>&1", "Send stdout and stderr to the same file"],
        ["cmd1 && cmd2 / cmd1 || cmd2", "Run cmd2 only on success / only on failure"],
        ["set -euo pipefail", "Exit on error, error on unset variables, fail pipelines on any stage"],
        ["\"${VAR:?msg}\"", "Abort with msg if VAR is unset or empty"],
        ["trap 'cleanup' EXIT", "Run cleanup whenever the script exits"],
        ["mktemp -d", "Create a unique temporary directory safely"],
        ["awk '{print $1}'", "Print the first whitespace-separated field"],
        ["sort | uniq -c | sort -rn", "Count and rank repeated lines"],
        ["jq -r '.items[].metadata.name'", "Extract raw strings from JSON"],
        ["flock -n LOCKFILE cmd", "Skip the run if another copy holds the lock"],
        ["shellcheck script.sh", "Static analysis that catches common Bash bugs"],
        ["*/15 * * * *", "cron: every 15 minutes"]
      ],
      lab: {
        goal: "Write a safe log-report script, prove it fails correctly, and schedule it.",
        steps: [
          "Generate a sample log: for i in $(seq 1 2000); do echo \"10.0.0.$((RANDOM % 20)) - - [x] \\\"GET /api HTTP/1.1\\\" $((RANDOM % 5 == 0 ? 500 : 200)) 512\"; done > access.log",
          "Write report.sh with set -euo pipefail, a usage function, a required -f LOGFILE argument checked with ${FILE:?}, and a trap that removes a mktemp working directory on EXIT.",
          "Make it print the top 5 IPs with awk, sort and uniq -c, and the count of 5xx responses with awk '$9 ~ /^5/'.",
          "Run shellcheck report.sh (install with brew install shellcheck or apt install shellcheck) and fix every warning.",
          "Prove the failure paths: run it with no arguments, with a missing file, and check that echo $? is non-zero and the temp directory is gone each time.",
          "Schedule it with cron or a systemd timer every 5 minutes using flock -n, writing output to a log file, and confirm a run appears."
        ],
        check: "shellcheck reports nothing, the script exits non-zero with a clear message on bad input, never leaves temp files behind, and the scheduled run produces output on its own."
      },
      interview: [
        {
          q: "What does set -euo pipefail do and what are its gotchas?",
          a: "-e exits when a command fails, -u treats unset variables as errors, and pipefail makes a pipeline return failure if any command in it fails rather than only the last. The gotchas are that -e is suppressed inside if conditions, while loops and && or || chains, and in functions called from those contexts, so it is not complete protection. Commands that are allowed to fail, such as grep with no matches, need || true. I use it as a default and add shellcheck plus explicit error handling for critical steps."
        },
        {
          q: "A script works when you run it but fails under cron. Why?",
          a: "cron runs with a minimal environment: a short PATH, no login profile, a different working directory and often a different user. So commands not in the default PATH, relative paths and variables set in your shell profile all break. Output also goes to local mail or nowhere, so the failure is silent. I would use absolute paths, set PATH and needed variables explicitly, redirect output to a log, and consider a systemd timer for better logging."
        },
        {
          q: "How do you stop two copies of a scheduled job running at the same time?",
          a: "On a single host I wrap the command in flock -n with a lock file, so a second copy exits immediately if the first still holds the lock. The kernel releases the lock if the process dies, unlike a hand-made pidfile which can go stale. Across several hosts I need a distributed lock, for example a DynamoDB conditional write or a Kubernetes CronJob with concurrencyPolicy Forbid. Making the job idempotent is still important because locks can fail."
        },
        {
          q: "Find the 10 most frequent error messages in a large log file.",
          a: "Something like grep ERROR app.log | sed -E 's/[0-9]{4}-[0-9-]+T[0-9:.]+Z? //' | sort | uniq -c | sort -rn | head. The sed step strips timestamps so identical messages group together; you might also strip IDs or numbers. For huge files, LC_ALL=C makes sort and grep much faster, and if the logs are JSON I would use jq to pull the message field instead of regex."
        }
      ],
      quiz: [
        {
          q: "Which command sends both stdout and stderr to out.log?",
          options: ["cmd 2>&1 > out.log", "cmd > out.log 2>&1", "cmd 2> out.log", "cmd | out.log"],
          answer: 1,
          why: "Redirections apply left to right. > out.log points stdout at the file, then 2>&1 points stderr at the same place. In the first option stderr is duplicated to the terminal before stdout is redirected."
        },
        {
          q: "Without pipefail, what is the exit code of: false | true ?",
          options: ["1", "It depends on the shell user", "0", "127"],
          answer: 2,
          why: "By default a pipeline returns the exit code of its last command, which is true, so 0. With set -o pipefail it would return 1."
        },
        {
          q: "What does trap 'rm -rf \"$TMP\"' EXIT do?",
          options: ["Removes TMP only when the user presses Ctrl+C", "Removes TMP immediately", "Prevents the script from exiting", "Removes TMP whenever the script exits, normally or on error"],
          answer: 3,
          why: "The EXIT trap runs when the shell exits for any reason, including errors under set -e and most signals, making it the standard cleanup hook."
        },
        {
          q: "Which tool is best for extracting fields from JSON output of kubectl or the AWS CLI?",
          options: ["jq", "grep", "cut", "tr"],
          answer: 0,
          why: "jq parses JSON properly and handles nesting, arrays and escaping. grep, cut and tr work on lines and characters and break when formatting changes."
        }
      ]
    },
    {
      id: "networking-for-devops",
      title: "Networking for DevOps engineers",
      mins: 120,
      summary: "You will be able to reason about IP addressing and subnets, trace how a DNS name becomes a connection, explain TCP, UDP, HTTP and TLS at interview depth, use SSH keys and tunnels, and debug a broken connection layer by layer with dig, curl, ss, traceroute and tcpdump.",
      sections: [
        {
          h: "Layers: a map for debugging, not trivia",
          p: [
            "The OSI model has seven layers, the TCP/IP model has four (link, internet, transport, application). In practice engineers use OSI numbers as shorthand: L3 is IP routing, L4 is TCP or UDP ports, L7 is HTTP. A network load balancer works at L4 and forwards connections; an application load balancer works at L7 and can route by host, path or header.",
            "The real value of layers is a debugging order. Can I resolve the name (DNS)? Can I reach the IP (routing, security groups, firewalls)? Can I open the port (TCP, a listener exists)? Does TLS negotiate (certificates)? Does the application return the right response (HTTP)? Work bottom to top, or binary-search from the middle, and say which layer you are testing."
          ]
        },
        {
          h: "IP addresses, CIDR and subnets",
          p: [
            "An IPv4 address is 32 bits. CIDR notation such as 10.0.0.0/16 says the first 16 bits are the network and the rest are hosts, so /16 has 65,536 addresses, /24 has 256 and /28 has 16. Each step down in prefix length doubles the size. In AWS, each subnet loses 5 addresses to reserved uses, so a /24 gives 251 usable IPs.",
            "Private ranges are 10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16. Plan VPC ranges so they do not overlap with other VPCs, offices or partners you may peer with later; overlapping CIDRs are painful to fix. Leave room: Kubernetes clusters that give every pod a VPC IP can exhaust small subnets quickly.",
            "Routing decides where packets go: the most specific matching route wins. A public subnet has a route to an internet gateway; a private subnet sends outbound traffic through a NAT gateway and cannot be reached from the internet directly. Security groups are stateful (return traffic is allowed automatically), network ACLs are stateless."
          ]
        },
        {
          h: "DNS: from name to address",
          p: [
            "When an app resolves api.example.com, it asks a local stub resolver, which asks a recursive resolver (your VPC resolver, 1.1.1.1, a corporate resolver). If the answer is not cached, the recursive resolver walks the hierarchy: root servers, then the .com servers, then the authoritative nameservers for example.com, which return the record. Every answer is cached for its TTL, which is why DNS changes are not instant.",
            "Know the record types: A (IPv4), AAAA (IPv6), CNAME (alias to another name, not allowed at the zone apex), MX (mail), TXT (verification, SPF), NS (delegation), SOA (zone metadata), PTR (reverse lookup), CAA (which CAs may issue certificates). Cloud providers offer alias records that act like a CNAME at the apex. Before a migration, lower the TTL well ahead of time so the cutover propagates quickly.",
            "In Kubernetes, pods resolve service names through CoreDNS, and the ndots:5 setting in /etc/resolv.conf means short external names try several search domains first. That causes extra queries and latency; using fully qualified names with a trailing dot avoids it."
          ],
          code: {
            lang: "bash",
            src: [
              "dig api.example.com                 # full answer with TTL",
              "dig +short api.example.com AAAA     # just the IPv6 addresses",
              "dig @1.1.1.1 example.com MX         # ask a specific resolver",
              "dig +trace example.com              # walk root -> TLD -> authoritative",
              "dig -x 8.8.8.8                      # reverse (PTR) lookup",
              "cat /etc/resolv.conf                # which resolver this host uses",
              "resolvectl status                   # systemd-resolved hosts"
            ]
          }
        },
        {
          h: "TCP, UDP, HTTP and TLS",
          p: [
            "TCP is connection oriented: a three-way handshake (SYN, SYN-ACK, ACK), ordered delivery, retransmission and flow control. UDP sends independent datagrams with no handshake or delivery guarantee, which suits DNS queries, metrics, video and QUIC (the transport under HTTP/3). Connection refused means nothing is listening or a firewall actively rejected; a timeout usually means packets are silently dropped, often by a security group or firewall.",
            "HTTP is a request and response protocol on top. Know the status classes: 2xx success, 3xx redirect, 4xx client error (401 unauthenticated, 403 forbidden, 404 not found, 429 rate limited), 5xx server error (502 bad gateway: the proxy got a bad or no response from upstream; 503 unavailable; 504 gateway timeout: the upstream was too slow). HTTP/2 multiplexes many requests on one TCP connection; HTTP/3 runs over QUIC on UDP.",
            "TLS encrypts and authenticates. The client checks that the server certificate is valid, not expired, issued by a trusted CA through a complete chain, and matches the hostname via the Subject Alternative Name. SNI tells the server which hostname the client wants, so one IP can serve many certificates. TLS 1.3 completes the handshake in one round trip. Most production TLS errors are expired certificates, missing intermediate certificates, or a hostname mismatch."
          ],
          code: {
            lang: "bash",
            src: [
              "# Verbose request: DNS, connect, TLS, headers",
              "curl -v https://api.example.com/healthz",
              "",
              "# Timing breakdown to find the slow phase",
              "curl -o /dev/null -s -w 'dns=%{time_namelookup} connect=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}\\n' https://api.example.com",
              "",
              "# Hit a specific IP while keeping the right Host and SNI",
              "curl -v --resolve api.example.com:443:10.0.1.25 https://api.example.com/",
              "",
              "# Inspect the certificate chain and expiry",
              "openssl s_client -connect api.example.com:443 -servername api.example.com -showcerts < /dev/null",
              "echo | openssl s_client -connect api.example.com:443 -servername api.example.com 2>/dev/null | openssl x509 -noout -dates -subject"
            ]
          }
        },
        {
          h: "SSH: keys, config and tunnels",
          p: [
            "SSH authenticates with key pairs. Generate an ed25519 key, put the public key in the server's ~/.ssh/authorized_keys, and disable password login. The private key never leaves your machine; protect it with a passphrase and ssh-agent. In the cloud, prefer short-lived access such as AWS SSM Session Manager or SSH certificates over long-lived keys spread across servers.",
            "Tunnels let you reach things you cannot reach directly. A local forward (-L) opens a port on your laptop that leads to a host reachable from the server, ideal for a private database. A remote forward (-R) does the reverse. ProxyJump (-J) hops through a bastion without copying keys onto it."
          ],
          code: {
            lang: "bash",
            src: [
              "ssh-keygen -t ed25519 -C 'me@laptop'",
              "ssh-copy-id -i ~/.ssh/id_ed25519.pub user@server",
              "",
              "# Reach a private RDS database through a bastion on localhost:5432",
              "ssh -N -L 5432:db.internal:5432 user@bastion.example.com",
              "",
              "# Jump through a bastion to a private host",
              "ssh -J user@bastion.example.com user@10.0.2.15",
              "",
              "# ~/.ssh/config so plain 'ssh app1' works",
              "# Host app1",
              "#   HostName 10.0.2.15",
              "#   User ubuntu",
              "#   ProxyJump bastion"
            ]
          }
        },
        {
          h: "Debugging a connection, layer by layer",
          p: [
            "Use the right tool per layer. dig for names. ping for basic reachability, though many networks block ICMP so a failed ping proves little. traceroute or mtr to see where along the path packets stop. nc -zv host port or curl to test a TCP port. ss -tlnp on the server to confirm something is listening, and on which address: a process bound to 127.0.0.1 is unreachable from outside even with the port open in the firewall.",
            "When you need ground truth, capture packets. tcpdump shows whether SYNs arrive, whether the server answers, and whether resets come back. Capture on the server and the client at the same time to tell a network drop from an application problem."
          ],
          code: {
            lang: "bash",
            src: [
              "nc -zv 10.0.2.15 8080             # is the TCP port open?",
              "mtr -rwc 20 api.example.com       # path with per-hop loss",
              "ss -tlnp | grep 8080              # listening, and on which address?",
              "ss -s                             # socket summary (many TIME-WAIT?)",
              "",
              "# Packets to/from port 8080, no name resolution, any interface",
              "sudo tcpdump -i any -nn port 8080",
              "# Only SYNs and RSTs: are connections attempted or rejected?",
              "sudo tcpdump -i any -nn 'tcp[tcpflags] & (tcp-syn|tcp-rst) != 0 and port 8080'",
              "# Save for Wireshark",
              "sudo tcpdump -i eth0 -nn -w /tmp/cap.pcap host 10.0.2.15"
            ]
          }
        }
      ],
      cheats: [
        ["/24, /20, /16", "256, 4,096 and 65,536 addresses"],
        ["10/8, 172.16/12, 192.168/16", "Private IPv4 ranges"],
        ["dig +short NAME / dig +trace NAME", "Quick answer / full delegation walk"],
        ["CNAME", "Alias to another name; not allowed at the zone apex"],
        ["TTL", "How long resolvers may cache a record"],
        ["curl -v / curl -w", "Verbose connection details / timing breakdown"],
        ["curl --resolve host:443:IP", "Test a specific backend with correct Host and SNI"],
        ["openssl s_client -servername", "Inspect a server's TLS certificate chain"],
        ["ss -tlnp", "What is listening, on which address and port"],
        ["ssh -L / -R / -J", "Local forward / remote forward / jump host"],
        ["tcpdump -i any -nn port N", "Capture packets on port N without DNS lookups"],
        ["502 vs 504", "Bad response from upstream vs upstream too slow"]
      ],
      lab: {
        goal: "Build a tiny two-container network locally and debug it with DNS, curl, ss and tcpdump.",
        steps: [
          "Create a network and a web server: docker network create labnet, then docker run -d --name web --network labnet nginx:alpine",
          "Start a toolbox on the same network: docker run -it --rm --network labnet --name tools nicolaka/netshoot",
          "Inside tools, resolve the service with dig web and nslookup web, then hit it with curl -v http://web/ and note each phase in the output.",
          "Break it: on your host run docker exec web nginx -s stop (the container exits) or docker network disconnect labnet web, then compare the errors from curl (could not resolve, connection refused, or timeout) and explain each.",
          "Restore it with docker start web (reconnect the network if you disconnected it), then in a second shell run docker run -it --rm --network container:web nicolaka/netshoot tcpdump -i any -nn port 80 while curling from tools. Identify the SYN, SYN-ACK and the HTTP request.",
          "Check a public certificate: openssl s_client -connect github.com:443 -servername github.com and read the issuer, subject and expiry dates.",
          "Calculate by hand how many /24 subnets fit in 10.20.0.0/16 and how many usable IPs each would have in AWS."
        ],
        check: "You can name the layer that failed for each break, point to the handshake in the tcpdump output, and answer 256 subnets with 251 usable addresses each."
      },
      interview: [
        {
          q: "What happens when you type a URL into a browser and press enter?",
          a: "The browser parses the URL and checks caches, then resolves the hostname through the OS stub resolver and a recursive resolver, which may walk root, TLD and authoritative servers. It opens a TCP connection with a three-way handshake to the IP and port 443 (or uses QUIC over UDP for HTTP/3), then performs a TLS handshake using SNI, verifying the certificate chain and hostname. It sends an HTTP request, which in production usually passes through a CDN, a load balancer and a reverse proxy to an application server that may call databases and caches. The response comes back, and the browser parses HTML and fetches further resources, reusing connections where possible. In an interview I would offer to go deep on whichever layer they care about."
        },
        {
          q: "A service cannot reach a database. How do you debug it?",
          a: "I work up the layers from the client side. First, does the DB hostname resolve to the expected IP (dig)? Then can I open the TCP port (nc -zv host 5432)? A timeout suggests a security group, NACL or routing problem; connection refused suggests nothing listening or the wrong port. On the DB side I check it listens on the right interface and that its own access rules allow the client. If TCP works I look at TLS and authentication errors in the app and DB logs, and if it is still unclear I capture packets with tcpdump on both ends."
        },
        {
          q: "What is the difference between a 502 and a 504 from a load balancer?",
          a: "Both mean the load balancer is fine but the upstream is not. A 502 means it got an invalid response or the connection was closed or refused, for example the app crashed, the target port is wrong or keep-alive timeouts are mismatched. A 504 means the upstream did not respond within the load balancer's timeout, pointing to slow requests, overloaded targets or a blocked network path. I would check target health, the app logs and latency metrics, and compare the app's idle timeout to the load balancer's."
        },
        {
          q: "Why might a DNS change take hours to take effect, and how do you plan around it?",
          a: "Resolvers and clients cache records for their TTL, and some clients and JVMs cache longer than they should. If the old record had a TTL of a day, some users keep the old answer for up to a day. Before a migration I lower the TTL to something like 60 seconds at least one old-TTL period in advance, make the change, verify, and raise the TTL afterwards. I also keep the old endpoint running until traffic to it drops off."
        },
        {
          q: "How does a local SSH port forward work and when would you use it?",
          a: "ssh -L 5432:db.internal:5432 bastion opens port 5432 on my laptop; anything I connect there is carried inside the encrypted SSH connection to the bastion, which then connects to db.internal on 5432. I use it to reach private resources like a database or an internal dashboard without exposing them publicly. In AWS I would rather use SSM Session Manager port forwarding, which needs no open inbound ports or long-lived SSH keys and is fully audited."
        }
      ],
      quiz: [
        {
          q: "How many usable IP addresses does an AWS subnet with a /26 prefix have?",
          options: ["64", "62", "59", "32"],
          answer: 2,
          why: "A /26 has 64 addresses, and AWS reserves 5 in each subnet (network, router, DNS, future use, broadcast), leaving 59. 62 is the classic non-AWS answer, which only removes network and broadcast."
        },
        {
          q: "A client gets connection timed out (not refused) when connecting to port 443. What is the most likely cause?",
          options: ["A firewall or security group silently dropping packets", "Nothing is listening on port 443", "An expired TLS certificate", "The DNS record has a long TTL"],
          answer: 0,
          why: "A timeout means no reply came back, typical of dropped packets. Nothing listening normally produces an immediate RST (refused). A TLS problem only shows up after TCP connects, and TTL does not cause timeouts."
        },
        {
          q: "Why can you not put a standard CNAME record at the zone apex (example.com)?",
          options: ["CNAMEs only work for IPv6", "The apex must hold SOA and NS records, and a CNAME cannot coexist with other records", "Browsers refuse to follow apex CNAMEs", "CNAMEs are only allowed for mail"],
          answer: 1,
          why: "A CNAME must be the only record at its name, but the apex always has SOA and NS records. Providers work around this with alias or ANAME style records."
        },
        {
          q: "Which tool shows you whether TCP SYN packets are actually arriving at a server?",
          options: ["dig", "traceroute", "free", "tcpdump"],
          answer: 3,
          why: "tcpdump captures packets on an interface and can filter on TCP flags. dig is for DNS, traceroute shows the path but not arrival at the service, and free shows memory."
        }
      ]
    },
    {
      id: "git-workflows",
      title: "Git and branching workflows",
      mins: 90,
      summary: "You will understand enough Git internals to stop fearing it, choose between trunk-based development and GitFlow with reasons, decide when to rebase or merge, keep PRs reviewable, cut tagged releases, and recover lost work with reflog.",
      sections: [
        {
          h: "Just enough internals",
          p: [
            "Git is a content-addressed store of objects. A blob holds file contents, a tree holds a directory listing, a commit points to a tree plus parent commits, an author and a message, and an annotated tag points to a commit with a message. Each object is named by a hash of its contents, so changing anything in history changes every hash after it.",
            "A branch is just a movable pointer to a commit, stored as a tiny file under .git/refs. HEAD points to the branch you are on. Understanding this makes rebases, resets and detached HEAD unscary: you are moving pointers and creating new commits, and old commits stay in the object store until garbage collected."
          ]
        },
        {
          h: "Trunk-based development versus GitFlow",
          p: [
            "Trunk-based development keeps one main branch that is always releasable. Developers merge small, short-lived branches (hours to a couple of days) behind CI, and use feature flags to hide unfinished work. It suits continuous delivery and web services, and DORA research links it to higher performance because integration happens constantly.",
            "GitFlow uses long-lived develop and main branches plus feature, release and hotfix branches. It fits software with versioned releases supported in parallel, such as installed products or mobile apps with app-store gates. For most cloud services it adds merge pain and delays integration. A middle ground many teams use is GitHub flow: branch from main, open a PR, merge after review and CI, deploy from main."
          ],
          list: [
            "Long-lived branches mean big, risky merges and late discovery of conflicts.",
            "Feature flags decouple deploy (code is in production) from release (users see it).",
            "Release branches are still fine in trunk-based workflows if you must patch an old version; cut them from main and cherry-pick fixes."
          ]
        },
        {
          h: "Rebase versus merge",
          p: [
            "Merge combines histories and records a merge commit; it never rewrites existing commits, so it is always safe on shared branches. Rebase replays your commits on top of another base, producing a linear history but new commit hashes. Squash merge collapses a PR into one commit on main.",
            "The golden rule: do not rebase commits other people have already based work on. Rebase your own feature branch to stay current with main and to clean up commits before review, then merge or squash into main. If you must force-push your own branch after rebasing, use --force-with-lease, which refuses to overwrite commits you have not seen."
          ],
          code: {
            lang: "bash",
            src: [
              "# Update your feature branch on top of the latest main",
              "git fetch origin",
              "git rebase origin/main",
              "# Fix conflicts, then: git add FILE && git rebase --continue",
              "",
              "# Tidy commits before review: squash fixups into their parents",
              "git commit --fixup=abc1234",
              "git rebase --autosquash origin/main",
              "",
              "# Push safely after rewriting your own branch",
              "git push --force-with-lease"
            ]
          }
        },
        {
          h: "PR hygiene, tags and releases",
          p: [
            "Small PRs get faster and better reviews and are easier to roll back. Aim for one logical change, a clear title, a description of why and how you tested it, and CI green before asking for review. Protect main with branch protection or rulesets: required reviews, required status checks, no direct pushes, and CODEOWNERS for sensitive paths like infrastructure or CI config.",
            "Releases are marked with annotated tags following semantic versioning: MAJOR for breaking changes, MINOR for backward-compatible features, PATCH for fixes. Pipelines often trigger on tag push to build and publish artefacts. Conventional commit messages (feat:, fix:) let tools generate changelogs and version bumps automatically."
          ],
          code: {
            lang: "bash",
            src: [
              "git tag -a v1.4.0 -m 'Release 1.4.0'",
              "git push origin v1.4.0",
              "git describe --tags            # e.g. v1.4.0-3-g9fceb02",
              "git log --oneline v1.3.0..v1.4.0   # what changed in this release"
            ]
          }
        },
        {
          h: "Recovering from mistakes",
          p: [
            "Almost nothing committed is truly lost. The reflog records every place HEAD has pointed, locally, for about 90 days by default. After a bad reset or a rebase gone wrong, find the old commit in git reflog and reset or branch back to it. Uncommitted changes that were never staged or stashed are the exception, so commit early and often on your branch.",
            "Know which undo fits. git revert creates a new commit that undoes an old one, which is the safe choice on shared branches. git reset moves your branch pointer and is for local history. git restore discards working tree changes. git bisect binary-searches history to find the commit that introduced a bug, and can run a test script automatically."
          ],
          code: {
            lang: "bash",
            src: [
              "git reflog                         # find where you were",
              "git branch rescue HEAD@{5}         # recover it as a branch",
              "git reset --hard ORIG_HEAD         # undo the last rebase or merge",
              "",
              "git revert 3f2a1bc                 # undo a commit already on main",
              "",
              "git bisect start",
              "git bisect bad HEAD",
              "git bisect good v1.3.0",
              "git bisect run ./test.sh          # exit 0 = good, non-zero = bad",
              "git bisect reset"
            ]
          }
        },
        {
          h: "Signed commits, secrets and monorepos",
          p: [
            "Commit author fields are just text, so anyone can claim to be anyone. Signing commits with GPG or, more simply now, an SSH key lets platforms mark them as verified, and branch rules can require signatures. Configure it once with gpg.format ssh and user.signingkey pointing at your public key, then commit.gpgsign true.",
            "Secrets committed to Git live in history forever, even after you delete the file. Rotate the secret first, then clean history only if needed. Prevent it with pre-commit hooks such as gitleaks and with server-side secret scanning.",
            "Monorepos put many services in one repository. They make atomic cross-service changes and shared tooling easy, but need path-filtered CI so a change to one service does not build everything, CODEOWNERS per directory, and sometimes sparse-checkout or build tools like Bazel, Nx or Turborepo. Polyrepos give clear ownership and simple CI but make cross-repo changes and dependency updates harder."
          ],
          code: {
            lang: "bash",
            src: [
              "git config --global gpg.format ssh",
              "git config --global user.signingkey ~/.ssh/id_ed25519.pub",
              "git config --global commit.gpgsign true",
              "git log --show-signature -1"
            ]
          }
        }
      ],
      cheats: [
        ["git rebase origin/main", "Replay your branch on top of the latest main"],
        ["git push --force-with-lease", "Force-push only if the remote has not moved unexpectedly"],
        ["git commit --fixup / rebase --autosquash", "Mark and fold fix commits into earlier ones"],
        ["git revert SHA", "New commit undoing SHA; safe on shared branches"],
        ["git reset --hard REF", "Move branch and working tree to REF; local only"],
        ["git reflog", "History of where HEAD has been; your undo log"],
        ["git bisect run ./test.sh", "Automatically find the commit that broke a test"],
        ["git tag -a v1.2.0 -m msg", "Create an annotated release tag"],
        ["git stash push -m msg", "Shelve uncommitted changes"],
        ["git cherry-pick SHA", "Apply one commit onto the current branch"],
        ["git log --oneline --graph --all", "Visual overview of branches"],
        ["SemVer MAJOR.MINOR.PATCH", "Breaking.Feature.Fix version numbering"]
      ],
      lab: {
        goal: "Practise the risky Git operations in a throwaway repo until recovery is routine.",
        steps: [
          "Create a repo: mkdir gitlab && cd gitlab && git init -b main, then make three commits on main.",
          "Branch with git switch -c feature, make three commits including one named 'wip typo', then add a commit on main so the histories diverge.",
          "Rebase feature onto main with git rebase main, resolve any conflict, then use git rebase -i main to squash the 'wip typo' commit (interactive rebase opens your editor).",
          "Simulate disaster: git reset --hard HEAD~3. Use git reflog to find the lost commit and recover with git branch rescue HEAD@{1} or git reset --hard to the right entry.",
          "Introduce a bug in one commit among several, write test.sh that exits non-zero when the bug is present, and find it with git bisect start, git bisect bad, git bisect good FIRST_SHA, git bisect run ./test.sh.",
          "Tag a release with git tag -a v0.1.0 -m 'first' and list changes since the start with git log --oneline v0.1.0~3..v0.1.0. Optionally set up SSH signing and verify with git log --show-signature -1."
        ],
        check: "You recovered the reset commits from the reflog, bisect named the exact bad commit, and git log --oneline --graph shows a clean linear feature history on top of main."
      },
      interview: [
        {
          q: "When would you rebase and when would you merge?",
          a: "I rebase my own unpublished or personal feature branch to keep it current with main and to tidy commits before review, because it gives a clean linear history. I merge, or squash merge, when integrating into shared branches, because merges never rewrite history that others depend on. I avoid rebasing commits that teammates have pulled, since it forces them to reconcile rewritten history. If I force-push my own branch I use --force-with-lease."
        },
        {
          q: "Trunk-based development or GitFlow: which would you choose and why?",
          a: "For a web service deployed continuously I would choose trunk-based development with short-lived branches, required CI and feature flags. It keeps integration continuous, conflicts small and lead time short, and research ties it to better delivery performance. GitFlow makes sense when you ship versioned releases and must maintain several in parallel, like desktop software or SDKs. Even then I would keep feature branches short and use release branches only for stabilisation and patches."
        },
        {
          q: "Someone pushed a commit with an AWS access key to a public repo. What do you do?",
          a: "First, treat the key as compromised and deactivate and rotate it immediately, because automated scanners find public keys within minutes. Then check CloudTrail for any activity using that key and contain anything suspicious. Only after that consider rewriting history with a tool like git filter-repo, coordinated with everyone who has clones, since the secret may already be copied. Finally, prevent recurrence with pre-commit secret scanning, push protection, and short-lived credentials such as OIDC roles instead of static keys."
        },
        {
          q: "You ran git reset --hard and lost a day of commits. Can you get them back?",
          a: "Yes, if they were committed. The reflog records every position of HEAD, so git reflog shows the commit before the reset, and I can create a branch from it or reset back to it. Reflog entries persist for around 90 days by default and objects are not garbage collected while referenced. Uncommitted, unstaged work is generally not recoverable, which is a reason to commit often on feature branches."
        },
        {
          q: "What are the pros and cons of a monorepo for infrastructure and services?",
          a: "A monorepo allows atomic changes across services and shared modules, one place for tooling and standards, and easy code discovery. The costs are CI that must be path-aware to avoid building everything, a need for fine-grained ownership through CODEOWNERS, and potential scale issues in very large repos. Polyrepos give clean boundaries and simple per-repo pipelines but make cross-cutting changes, version alignment and discoverability harder. I choose based on team structure and how often changes span services."
        }
      ],
      quiz: [
        {
          q: "Which command safely undoes a commit that is already on a shared main branch?",
          options: ["git reset --hard HEAD~1 then force push", "git revert SHA", "git rebase -i and drop the commit", "git checkout SHA"],
          answer: 1,
          why: "git revert adds a new commit that reverses the change without rewriting history. The reset and rebase options rewrite shared history and need a force push; checkout just moves HEAD."
        },
        {
          q: "What does git push --force-with-lease protect against?",
          options: ["Pushing to the wrong remote", "Pushing unsigned commits", "Overwriting remote commits you have not fetched and seen", "Pushing large files"],
          answer: 2,
          why: "It only forces the push if the remote branch still points where your last fetch said it did, so you do not silently destroy a teammate's new commits."
        },
        {
          q: "In Git, what is a branch?",
          options: ["A movable pointer to a commit", "A full copy of the repository", "A separate object database", "A list of changed files"],
          answer: 0,
          why: "A branch is a reference naming a single commit, updated as you commit. Commits and trees hold content; the branch is just a pointer."
        },
        {
          q: "A release goes from v2.3.1 to add a backward-compatible feature. Under semantic versioning the next version is:",
          options: ["v3.0.0", "v2.3.2", "v2.3.1-feature", "v2.4.0"],
          answer: 3,
          why: "Backward-compatible features bump MINOR and reset PATCH, giving v2.4.0. MAJOR is for breaking changes and PATCH for fixes only."
        }
      ]
    },
    {
      id: "python-automation",
      title: "Automation with Python",
      mins: 100,
      summary: "You will be able to turn one-off shell hacks into reliable Python tools: run commands with subprocess, call HTTP APIs with requests, automate AWS with boto3, build a proper CLI with argparse, handle errors and retries, keep operations idempotent and ship the result as an installable package. You will also know when Go is the better choice.",
      sections: [
        {
          h: "Scripts versus tools",
          p: [
            "A script is something you run once or by hand. A tool is something other people, pipelines or cron run without you watching. Tools need a clear CLI with help text, sensible exit codes (0 for success, non-zero for failure), logging to stderr, a dry-run mode for anything destructive, and tests for the logic that matters.",
            "Python is the default language for this in DevOps because it is readable, installed nearly everywhere, and has first-class SDKs for every cloud and most SaaS APIs. Structure even small tools with a main function and an if __name__ == '__main__' guard so the logic can be imported and tested."
          ]
        },
        {
          h: "Running commands with subprocess",
          p: [
            "subprocess.run is the one function you need for most cases. Pass the command as a list, not a string, so arguments are not reparsed by a shell; this avoids quoting bugs and command injection. Use check=True to raise on non-zero exit, capture_output=True with text=True to get strings back, and always set a timeout so a hung command does not hang your tool forever.",
            "Avoid shell=True unless you truly need shell features, and never with untrusted input. If you find yourself parsing complex command output, look for a JSON output flag (kubectl -o json, aws --output json) or an SDK instead."
          ],
          code: {
            lang: "python",
            src: [
              "import json",
              "import subprocess",
              "",
              "def kubectl_json(*args: str) -> dict:",
              "    \"\"\"Run kubectl and return parsed JSON, raising on failure.\"\"\"",
              "    result = subprocess.run(",
              "        ['kubectl', *args, '-o', 'json'],",
              "        check=True, capture_output=True, text=True, timeout=30,",
              "    )",
              "    return json.loads(result.stdout)",
              "",
              "try:",
              "    pods = kubectl_json('get', 'pods', '-n', 'default')",
              "except subprocess.CalledProcessError as e:",
              "    print(f'kubectl failed ({e.returncode}): {e.stderr.strip()}')",
              "    raise SystemExit(1)",
              "except subprocess.TimeoutExpired:",
              "    raise SystemExit('kubectl timed out')",
              "",
              "for p in pods['items']:",
              "    print(p['metadata']['name'], p['status']['phase'])"
            ]
          }
        },
        {
          h: "HTTP APIs with requests: timeouts and retries",
          p: [
            "requests has no default timeout, so a call to a stuck server can block forever. Always pass timeout, ideally as a tuple of connect and read seconds. Call raise_for_status() so 4xx and 5xx responses become exceptions instead of silently returning error pages.",
            "Networks fail, so retry transient errors with exponential backoff, but only for idempotent requests (GET, PUT, DELETE) or when the API supports idempotency keys. Retrying a POST that creates a resource can create duplicates. A Session reuses connections and is the place to mount a retry policy and set auth headers once. httpx is a good modern alternative with async support."
          ],
          code: {
            lang: "python",
            src: [
              "import os",
              "import requests",
              "from requests.adapters import HTTPAdapter",
              "from urllib3.util.retry import Retry",
              "",
              "def make_session() -> requests.Session:",
              "    s = requests.Session()",
              "    retry = Retry(",
              "        total=5, backoff_factor=0.5,",
              "        status_forcelist=[429, 500, 502, 503, 504],",
              "        allowed_methods=['GET', 'PUT', 'DELETE'],",
              "        respect_retry_after_header=True,",
              "    )",
              "    s.mount('https://', HTTPAdapter(max_retries=retry))",
              "    s.headers['Authorization'] = f\"Bearer {os.environ['API_TOKEN']}\"",
              "    return s",
              "",
              "session = make_session()",
              "resp = session.get('https://api.example.com/v1/deployments', timeout=(3, 15))",
              "resp.raise_for_status()",
              "for d in resp.json()['items']:",
              "    print(d['id'], d['status'])"
            ]
          }
        },
        {
          h: "boto3 basics: credentials, clients, pagination, errors",
          p: [
            "boto3 finds credentials through a standard chain: environment variables, the shared config and credentials files (profiles, including SSO), then roles attached to the compute (EC2 instance profile via IMDSv2, ECS task role, EKS pod identity or IRSA). Never hard-code keys. Locally use aws sso login with a profile; in CI use OIDC to assume a role; in AWS use the attached role, scoped with least-privilege IAM.",
            "Use clients (boto3.client) rather than the older resource interface, which AWS has said will not get new features. Most list calls return pages, so use paginators or you will silently process only the first page. Catch botocore.exceptions.ClientError and inspect the error code to handle cases like a missing resource or throttling, and configure the SDK's retry mode instead of writing your own loops."
          ],
          code: {
            lang: "python",
            src: [
              "import boto3",
              "from botocore.config import Config",
              "from botocore.exceptions import ClientError",
              "",
              "cfg = Config(retries={'mode': 'adaptive', 'max_attempts': 10})",
              "session = boto3.Session(profile_name='dev', region_name='eu-west-1')",
              "ec2 = session.client('ec2', config=cfg)",
              "",
              "# Find running instances missing an 'owner' tag, across all pages",
              "paginator = ec2.get_paginator('describe_instances')",
              "pages = paginator.paginate(Filters=[{'Name': 'instance-state-name', 'Values': ['running']}])",
              "for page in pages:",
              "    for res in page['Reservations']:",
              "        for inst in res['Instances']:",
              "            tags = {t['Key']: t['Value'] for t in inst.get('Tags', [])}",
              "            if 'owner' not in tags:",
              "                print(inst['InstanceId'])",
              "",
              "try:",
              "    session.client('s3').head_bucket(Bucket='maybe-missing-bucket')",
              "except ClientError as e:",
              "    if e.response['Error']['Code'] in ('404', 'NoSuchBucket'):",
              "        print('bucket does not exist')",
              "    else:",
              "        raise"
            ]
          }
        },
        {
          h: "A real CLI: argparse, logging, exit codes and idempotence",
          p: [
            "argparse is in the standard library and gives you help text, types, defaults and subcommands for free. Typer or Click are pleasant alternatives for larger tools. Use the logging module rather than print, with a --verbose flag to raise the level, and send logs to stderr.",
            "Idempotence means running the tool twice gives the same end state as running it once. Check current state before acting (does the tag already exist, is the bucket already encrypted), make changes only when needed, and report what changed. This makes tools safe to retry after partial failures and safe to run from schedulers. Pair it with a --dry-run flag that shows the plan without changing anything, the same idea as terraform plan."
          ],
          code: {
            lang: "python",
            src: [
              "#!/usr/bin/env python3",
              "\"\"\"Ensure every running EC2 instance has an 'owner' tag.\"\"\"",
              "import argparse, logging, sys",
              "import boto3",
              "",
              "log = logging.getLogger('tagger')",
              "",
              "def main(argv=None) -> int:",
              "    ap = argparse.ArgumentParser(description=__doc__)",
              "    ap.add_argument('--owner', required=True)",
              "    ap.add_argument('--region', default='eu-west-1')",
              "    ap.add_argument('--dry-run', action='store_true')",
              "    ap.add_argument('-v', '--verbose', action='store_true')",
              "    args = ap.parse_args(argv)",
              "    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO,",
              "                        format='%(levelname)s %(message)s')",
              "    ec2 = boto3.client('ec2', region_name=args.region)",
              "    changed = 0",
              "    for page in ec2.get_paginator('describe_instances').paginate():",
              "        for r in page['Reservations']:",
              "            for i in r['Instances']:",
              "                if any(t['Key'] == 'owner' for t in i.get('Tags', [])):",
              "                    continue  # already correct: idempotent skip",
              "                log.info('%s %s', 'would tag' if args.dry_run else 'tagging', i['InstanceId'])",
              "                if not args.dry_run:",
              "                    ec2.create_tags(Resources=[i['InstanceId']], Tags=[{'Key': 'owner', 'Value': args.owner}])",
              "                changed += 1",
              "    log.info('%d instance(s) %s', changed, 'need tagging' if args.dry_run else 'tagged')",
              "    return 0",
              "",
              "if __name__ == '__main__':",
              "    sys.exit(main())"
            ]
          }
        },
        {
          h: "Packaging, dependencies, and when to use Go instead",
          p: [
            "Pin dependencies so a tool behaves the same next month. Use a virtual environment per project, declare the tool in pyproject.toml with a console script entry point, and install it with pipx or uv tool install so it gets an isolated environment. uv is now a popular fast option for creating environments, locking dependencies and running scripts. For CI and servers, shipping the tool in a small container image is often the simplest distribution.",
            "Choose Go when you need a single static binary with no runtime to install, very fast startup, strong concurrency, or you are writing Kubernetes controllers and operators, where the ecosystem (client-go, controller-runtime) is Go first. Stay with Python for glue, data wrangling, quick iteration and anything where the SDK or library you need is best in Python. Being able to argue this trade-off is a common interview signal."
          ],
          code: {
            lang: "toml",
            src: [
              "# pyproject.toml",
              "[project]",
              "name = \"ec2-tagger\"",
              "version = \"0.1.0\"",
              "requires-python = \">=3.11\"",
              "dependencies = [\"boto3>=1.34\"]",
              "",
              "[project.scripts]",
              "ec2-tagger = \"ec2_tagger.cli:main\"",
              "",
              "[build-system]",
              "requires = [\"hatchling\"]",
              "build-backend = \"hatchling.build\""
            ]
          }
        }
      ],
      cheats: [
        ["subprocess.run([...], check=True, capture_output=True, text=True, timeout=30)", "Safe way to run a command and get its output"],
        ["shell=True", "Runs through a shell; avoid, especially with untrusted input"],
        ["requests.get(url, timeout=(3, 15))", "Always set connect and read timeouts"],
        ["resp.raise_for_status()", "Turn HTTP 4xx and 5xx into exceptions"],
        ["Retry(..., status_forcelist=[429, 502, 503])", "Retry transient HTTP errors with backoff"],
        ["client.get_paginator('list_x')", "Iterate every page of an AWS list call"],
        ["botocore.exceptions.ClientError", "Exception for AWS API errors; check e.response['Error']['Code']"],
        ["Config(retries={'mode': 'adaptive'})", "Let boto3 handle throttling and retries"],
        ["argparse / --dry-run", "CLI parsing; show the plan without making changes"],
        ["if __name__ == '__main__':", "Run main only when executed, not when imported"],
        ["pipx install . / uv tool install .", "Install a CLI tool in its own isolated environment"],
        ["Idempotent", "Running it twice leaves the same end state as running it once"]
      ],
      lab: {
        goal: "Build an idempotent CLI tool that calls an HTTP API and a cloud-style API, with retries, dry-run and tests, all locally.",
        steps: [
          "Create a project: mkdir health-cli && cd health-cli && python3 -m venv .venv && . .venv/bin/activate && pip install requests boto3 pytest",
          "Write health.py with argparse that takes --url (repeatable) and --timeout, checks each URL with a requests Session that has a Retry adapter, and exits 1 if any check fails. Test it with --url https://httpbin.org/status/200 --url https://httpbin.org/status/503.",
          "Add a subcommand that ensures an S3 bucket exists with versioning enabled, using boto3 against LocalStack: docker run -d -p 4566:4566 localstack/localstack and pass endpoint_url='http://localhost:4566' to the client with dummy credentials (AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test). If LocalStack now asks for an auth token, use the moto library's mock_aws decorator inside your tests instead.",
          "Make it idempotent: call head_bucket and get_bucket_versioning first, only create or update when needed, and log 'no change' otherwise. Add --dry-run.",
          "Run the S3 command twice and confirm the second run reports no change.",
          "Write two pytest tests: one that mocks requests to return a 503 and asserts exit code 1, and one for the dry-run path. Run pytest -q.",
          "Add a pyproject.toml with a [project.scripts] entry and install it with pipx install . or uv tool install . so it runs as a normal command."
        ],
        check: "The tool returns exit code 0 or 1 correctly, the second S3 run makes no changes, pytest passes, and the installed command works from any directory."
      },
      interview: [
        {
          q: "When do you write a Bash script versus a Python tool?",
          a: "Bash is right for short glue that mainly calls other commands: container entrypoints, simple CI steps, quick one-offs. I switch to Python when there is real logic, data structures, JSON or API calls, error handling across many steps, or a need for tests and reuse. A rough threshold is around 100 lines or anything others will depend on. Python also gives me proper SDKs, such as boto3, instead of parsing CLI output."
        },
        {
          q: "What does idempotent mean, and how do you make an automation script idempotent?",
          a: "An operation is idempotent if running it once or many times leaves the system in the same state. I make scripts idempotent by reading current state first and acting only on the difference, using create-if-not-exists or upsert style API calls, and using stable identifiers or idempotency tokens for creates. This lets me retry safely after partial failure and run the job on a schedule. A dry-run mode that prints the planned changes is a natural by-product."
        },
        {
          q: "How do you handle credentials in a Python tool that talks to AWS?",
          a: "I never put keys in code or config files. I rely on the boto3 default credential chain: SSO profiles for humans locally, OIDC-assumed roles in CI, and attached roles in AWS such as instance profiles with IMDSv2, ECS task roles or EKS pod identity. The role gets least-privilege permissions for exactly the API calls the tool makes. That way credentials are short-lived and auditable, and nothing secret ends up in Git."
        },
        {
          q: "Your script calls a flaky internal API. How do you make it robust?",
          a: "I set explicit connect and read timeouts so it never hangs, use a Session with a retry policy using exponential backoff and jitter for transient failures such as 429 and 5xx, and respect Retry-After headers. I only retry idempotent operations, or use idempotency keys for creates. I log each failure with enough context, fail with a non-zero exit code if retries are exhausted, and consider a circuit breaker or overall deadline if many calls are involved."
        },
        {
          q: "Why might a team write internal tooling in Go instead of Python?",
          a: "Go compiles to a single static binary, so distribution is just copying a file with no interpreter or dependency conflicts, which is great for CLIs used across many machines and for small container images. It starts quickly, handles concurrency well with goroutines, and is the native language of Kubernetes, Terraform and much cloud-native tooling, so controllers and providers are easier to write. The trade-off is slower iteration and more code for quick data manipulation, where Python shines."
        }
      ],
      quiz: [
        {
          q: "What is the main risk of calling requests.get(url) without a timeout?",
          options: ["The request will use HTTP/1.0", "The call can block forever if the server stops responding", "The response body will be truncated", "Certificates are not verified"],
          answer: 1,
          why: "requests has no default timeout, so a stalled connection can hang the tool indefinitely. Protocol version, truncation and certificate verification are unrelated."
        },
        {
          q: "Why pass subprocess.run a list like ['ls', '-l', path] instead of a string with shell=True?",
          options: ["Lists run faster on Linux", "Strings are not supported in Python 3", "It avoids shell parsing, so special characters in path cannot inject commands", "It makes stdout bytes instead of text"],
          answer: 2,
          why: "With a list, arguments go straight to the program without a shell, so quoting bugs and injection through values like a path containing ; rm -rf are avoided. Strings are supported, and the list form has nothing to do with output type."
        },
        {
          q: "A boto3 call to list S3 objects returns only 1,000 keys from a bucket with 50,000. What should you do?",
          options: ["Increase the client timeout", "Switch to the resource interface", "Call the API with a larger region", "Use a paginator to iterate over all pages"],
          answer: 3,
          why: "list_objects_v2 returns at most 1,000 keys per page. A paginator follows the continuation tokens for you. Timeouts and regions do not change page size."
        },
        {
          q: "Which HTTP request is generally safe to retry automatically?",
          options: ["GET /v1/servers/42", "POST /v1/payments without an idempotency key", "POST /v1/orders", "Any request that returned 400"],
          answer: 0,
          why: "GET is idempotent and has no side effects, so retrying it is safe. Retrying a create-style POST can duplicate charges or orders, and 400 is a client error that will fail again."
        }
      ]
    }
  ]
});
