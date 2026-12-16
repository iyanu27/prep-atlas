// Interview question banks: Linux, Git, Docker, Jenkins (original content).
// Format: plain JS, double-quoted strings only. Consumed as window.DEVOPS_IQ.
window.DEVOPS_IQ = (window.DEVOPS_IQ || []).concat([
  // =====================================================================
  // LINUX
  // =====================================================================
  {
    id: "linux",
    title: "Linux",
    blurb: "Processes, systemd, boot, filesystems, memory, networking and the on-call triage scenarios every DevOps interview eventually reaches.",
    items: [
      // ---------- Processes and signals ----------
      {
        id: "linux-process-states",
        cat: "Processes and systemd",
        level: "E",
        q: "What process states will you see in ps or top, and what does each tell you when debugging?",
        a: [
          "The STAT column gives me a single letter. R is running or runnable on a CPU queue, S is interruptible sleep (waiting for an event, which is most processes most of the time), D is uninterruptible sleep, almost always blocked on I/O in the kernel, T is stopped by a signal or a debugger, and Z is a zombie: the process has exited but its parent has not called wait() to collect the exit status.",
          "D and Z are the two that matter on call. A pile of D-state processes means something below them is stuck, usually a slow disk, a hung NFS mount or a storage path failover, and you cannot kill them, even with SIGKILL, until the I/O returns. They also count toward load average, which is why load can be 40 on a box with idle CPUs.",
          "Zombies themselves use no memory beyond a process table slot, so a few are harmless. Thousands of them mean a parent that never reaps children; the fix is to fix or restart the parent, because killing the zombie does nothing. When the parent dies, init (PID 1) adopts and reaps them."
        ],
        code: {
          lang: "bash",
          src: [
            "ps -eo pid,ppid,stat,wchan:32,cmd | awk '$3 ~ /^D/'   # who is stuck in I/O and on what kernel function",
            "ps -eo pid,ppid,stat,cmd | awk '$3 ~ /^Z/'            # zombies and their parent PID",
            "cat /proc/1234/stack                                    # kernel stack of a stuck task (root)"
          ]
        },
        followups: [
          "Why can't you kill a process in D state?",
          "How would you get rid of 5000 zombies without rebooting?",
          "What does the wchan column show?"
        ]
      },
      {
        id: "linux-signals",
        cat: "Processes and systemd",
        level: "E",
        q: "Explain SIGTERM, SIGKILL, SIGHUP and SIGINT. Why should you not reach for kill -9 first?",
        a: [
          "SIGTERM (15) is the polite request to exit; the process can catch it, finish in-flight work, flush buffers, release locks and exit cleanly. SIGINT (2) is what Ctrl-C sends and is also catchable. SIGHUP (1) originally meant the terminal hung up; many daemons such as nginx reuse it as 'reload your config'. SIGKILL (9) and SIGSTOP cannot be caught or ignored; the kernel just removes the process.",
          "I avoid kill -9 as a first move because it skips all cleanup: temp files and PID files stay behind, a database can be left needing crash recovery, child processes can be orphaned, and half-written files stay half-written. My pattern is SIGTERM, wait a sensible grace period, then SIGKILL, which is exactly what systemd, Docker and Kubernetes do for you.",
          "If SIGKILL does not work either, the process is almost certainly in D state in the kernel or is a zombie, and that tells me to look at storage or the parent, not to send more signals."
        ],
        code: {
          lang: "bash",
          src: [
            "kill -TERM 1234; sleep 10; kill -0 1234 2>/dev/null && kill -KILL 1234",
            "kill -l                       # list signal names and numbers",
            "grep -E 'Sig(Cgt|Ign|Blk)' /proc/1234/status   # which signals it catches, ignores, blocks"
          ]
        },
        followups: [
          "How does systemd stop a service, step by step?",
          "What happens to child processes when the parent gets SIGKILL?",
          "How would you send a signal to a whole process group?"
        ]
      },
      {
        id: "linux-fork-exec-orphans",
        cat: "Processes and systemd",
        level: "M",
        q: "How does Linux start a new program, and what are orphaned and daemonized processes?",
        a: [
          "Process creation is fork then exec. fork (really clone under the hood) duplicates the calling process with copy-on-write memory, so it is cheap; the child then calls one of the exec family to replace its image with the new program while keeping its PID, open file descriptors that are not marked close-on-exec, and environment. The shell does this for every command you type.",
          "If a parent exits before its child, the child is orphaned and gets re-parented to PID 1 or to the nearest ancestor that registered as a subreaper (systemd does this for user sessions). That is normal and fine; init will reap it when it exits.",
          "Classic daemonizing was a double fork plus setsid to detach from the terminal. With systemd I prefer services that stay in the foreground (Type=simple or Type=exec, or Type=notify if the app supports sd_notify) and let systemd handle logging, restarts and cgroup tracking. Self-daemonizing apps need Type=forking and a correct PIDFile, which is a common source of 'systemd thinks it died' bugs."
        ],
        followups: [
          "What is copy-on-write and why does it make fork cheap?",
          "Why do file descriptor leaks across exec cause security problems?",
          "What is a subreaper?"
        ]
      },
      // ---------- systemd and boot ----------
      {
        id: "linux-boot-process",
        cat: "Processes and systemd",
        level: "M",
        q: "Walk me through what happens from power-on until you get a login prompt on a modern Linux server.",
        a: [
          "Firmware first: UEFI (or legacy BIOS) runs POST, then UEFI reads the EFI system partition and runs the bootloader, typically shim plus GRUB on distro servers or systemd-boot on some setups. GRUB loads the kernel and the initramfs into memory and passes the kernel command line, which includes things like root= and console settings.",
          "The kernel decompresses, initializes memory, CPUs and built-in drivers, then unpacks the initramfs as a temporary root and runs its init. The initramfs exists to load whatever is needed to find the real root filesystem: storage and RAID drivers, LVM, LUKS decryption, network root. Once it mounts the real root it switches root and executes /sbin/init, which on nearly every distro is systemd as PID 1.",
          "systemd reads its units, works toward the default target (multi-user.target on servers), mounts filesystems from fstab, starts udev, networking, sshd and everything else in parallel based on dependencies, and finally getty gives you a login prompt. When I debug slow boots I use systemd-analyze blame and critical-chain; when I debug boots that fail, I look for an emergency shell caused by a bad fstab entry or a missing initramfs driver, and I use the serial console or cloud provider console because SSH is not up yet."
        ],
        code: {
          lang: "bash",
          src: [
            "systemd-analyze                     # firmware, loader, kernel, userspace times",
            "systemd-analyze critical-chain      # what actually gated reaching the default target",
            "journalctl -b -1 -p err             # errors from the previous boot",
            "cat /proc/cmdline                   # what the bootloader passed to the kernel"
          ]
        },
        followups: [
          "A server drops to an emergency shell after a reboot. What do you check?",
          "Why does a bad fstab line break boot, and how does nofail help?",
          "How would you regenerate the initramfs after adding a storage driver?"
        ]
      },
      {
        id: "linux-systemd-unit",
        cat: "Processes and systemd",
        level: "E",
        q: "Write a systemd unit for a Go or Python web service and explain the important directives.",
        a: [
          "I keep the service in the foreground and let systemd do the supervising. In the Unit section I declare ordering, usually After=network-online.target with Wants=network-online.target if it needs the network at start. In the Service section I set the user, working directory, environment file, ExecStart with an absolute path, Restart=on-failure with a RestartSec back-off, and a sensible TimeoutStopSec so SIGTERM gets a chance before SIGKILL.",
          "I also add cheap hardening: a dedicated non-root user or DynamicUser, NoNewPrivileges, ProtectSystem=strict with explicit ReadWritePaths, PrivateTmp, and resource limits such as MemoryMax because each service is its own cgroup. systemd-analyze security scores a unit and tells you what you have not locked down.",
          "Common mistakes: putting the unit in /usr/lib instead of /etc/systemd/system, forgetting daemon-reload after editing, using a relative ExecStart, and editing vendor units in place instead of using systemctl edit to create a drop-in override."
        ],
        code: {
          lang: "ini",
          src: [
            "# /etc/systemd/system/linkly.service",
            "[Unit]",
            "Description=Linkly API",
            "Wants=network-online.target",
            "After=network-online.target",
            "",
            "[Service]",
            "User=linkly",
            "EnvironmentFile=/etc/linkly/env",
            "ExecStart=/opt/linkly/bin/linkly --port 8080",
            "Restart=on-failure",
            "RestartSec=5",
            "TimeoutStopSec=30",
            "NoNewPrivileges=yes",
            "ProtectSystem=strict",
            "ReadWritePaths=/var/lib/linkly",
            "PrivateTmp=yes",
            "MemoryMax=512M",
            "",
            "[Install]",
            "WantedBy=multi-user.target"
          ]
        },
        followups: [
          "What is the difference between Wants and Requires, and After?",
          "How do you override one setting in a vendor-provided unit?",
          "What does StartLimitBurst do when a service crash-loops?"
        ]
      },
      {
        id: "linux-service-wont-start",
        cat: "Processes and systemd",
        level: "M",
        q: "A service fails to start after a deploy. How do you debug it with systemd tools?",
        a: [
          "I start with systemctl status, which shows the active state, the main PID, the exit code or signal and the last log lines. Then journalctl -u for that unit with -e or --since to see the full startup output. Most failures are visible right there: a missing file, a permissions error, a port already in use, a bad config value.",
          "If the journal is empty or unhelpful, I check the unit itself with systemctl cat to see the effective unit including drop-ins, and confirm the ExecStart path exists and is executable for that user. I run the exact ExecStart command by hand as the service user with sudo -u to reproduce it outside systemd, being careful about environment differences, because systemd does not load your shell profile.",
          "Then I check systemd-specific causes: a hit start rate limit (status says start-limit-hit; fix the cause, then systemctl reset-failed), hardening options such as ProtectSystem blocking a write path, SELinux or AppArmor denials (ausearch -m avc or the journal), and dependency failures where a required unit failed first. If it was fine before the deploy, I diff the config and the unit against the previous release."
        ],
        code: {
          lang: "bash",
          src: [
            "systemctl status linkly --no-pager -l",
            "journalctl -u linkly -b --no-pager | tail -50",
            "systemctl cat linkly                       # unit plus drop-ins as systemd sees it",
            "sudo -u linkly /opt/linkly/bin/linkly --port 8080   # reproduce by hand",
            "ss -ltnp | grep 8080                       # is something else on the port?",
            "systemctl reset-failed linkly && systemctl start linkly"
          ]
        },
        followups: [
          "Why does a command work in your shell but not under systemd?",
          "How would you see SELinux denials for this service?",
          "What does systemctl list-dependencies show you?"
        ]
      },
      // ---------- Filesystems and storage ----------
      {
        id: "linux-inodes",
        cat: "Filesystems and storage",
        level: "E",
        q: "What is an inode, and how can a disk be 'full' when df shows free space?",
        a: [
          "An inode is the on-disk record for a file: owner, permissions, timestamps, size, link count and pointers to the data blocks. It does not hold the name; names live in directory entries that point at inode numbers, which is why hard links work and why renaming within a filesystem is instant.",
          "On ext4 the number of inodes is fixed when the filesystem is created. If an application writes millions of tiny files, such as session files, mail queue entries or a cache with no eviction, you can run out of inodes while df -h still shows gigabytes free. Writes then fail with 'No space left on device', which confuses people. df -i shows inode usage.",
          "The fix is to find and clean the directory with the huge file count, then fix the app. Longer term, XFS allocates inodes dynamically so it rarely hits this, and on ext4 you can choose a smaller bytes-per-inode ratio at mkfs time for small-file workloads."
        ],
        code: {
          lang: "bash",
          src: [
            "df -i /var",
            "# count files per directory, one filesystem only",
            "sudo find /var -xdev -type f | cut -d/ -f2-4 | sort | uniq -c | sort -rn | head",
            "ls -i file; stat file            # inode number and metadata"
          ]
        },
        followups: [
          "What is the difference between a hard link and a symlink at the inode level?",
          "Why can't you hard link across filesystems?",
          "How would you delete 10 million files in one directory efficiently?"
        ]
      },
      {
        id: "linux-disk-full-du-df",
        cat: "Filesystems and storage",
        level: "M",
        q: "Scenario: df says /var is 100% full, but du on /var only adds up to half of that. What is going on?",
        a: [
          "The classic cause is a deleted file that is still held open. When you rm a file the directory entry goes away, so du no longer sees it, but the inode and its blocks are only freed when the last open file descriptor is closed. A log file deleted by someone or by a bad rotation while the app still writes to it keeps growing invisibly.",
          "I find it with lsof +L1 (open files with a link count of zero) or by looking for '(deleted)' in /proc/*/fd. The clean fix is to make the process reopen its files: restart it or send its reload signal. If I cannot restart right now, I can truncate the file through the process's file descriptor, which frees the space immediately without touching the process.",
          "Other causes I would check: data hidden under a mount point (files written to /var/log before a separate filesystem was mounted on top of it; bind-mount the parent elsewhere to see them), reserved blocks on ext4 (5% reserved for root by default), and on filesystems such as btrfs or with LVM thin snapshots, space held by snapshots. Then I fix the root cause: logrotate with copytruncate or a proper postrotate reload, and alerts on disk usage growth rate rather than just a threshold."
        ],
        code: {
          lang: "bash",
          src: [
            "sudo lsof +L1 | sort -k7 -n | tail          # deleted-but-open files, biggest last",
            "sudo ls -l /proc/*/fd 2>/dev/null | grep '(deleted)'",
            "sudo truncate -s 0 /proc/4321/fd/7          # free space without restarting",
            "# look under a mount point",
            "sudo mount --bind / /mnt/root && sudo du -sh /mnt/root/var/log"
          ]
        },
        followups: [
          "Why is copytruncate in logrotate slightly lossy?",
          "What are reserved blocks and when would you change them with tune2fs?",
          "How would you alert on this before it hits 100%?"
        ]
      },
      {
        id: "linux-extend-filesystem",
        cat: "Filesystems and storage",
        level: "M",
        q: "Your cloud VM's root volume is almost full. How do you grow it without downtime?",
        a: [
          "On AWS, GCP or Azure I first snapshot the volume, then grow the block device through the provider (for example modify-volume on EBS). Online resizing is supported for the common cases, so no detach or reboot is needed. The OS then needs two more steps: grow the partition, and grow the filesystem.",
          "lsblk shows the new disk size. growpart from cloud-utils extends the partition in place. Then resize2fs for ext4 or xfs_growfs for XFS (XFS takes the mount point, not the device, and can only grow, never shrink). If there is LVM in the middle, it is pvresize, then lvextend with -r to resize the filesystem in the same step.",
          "I would also ask why it filled up. Growing disks forever is a cost leak; usually the real fix is log retention, moving data to its own volume, or cleaning old container images."
        ],
        code: {
          lang: "bash",
          src: [
            "lsblk                                # disk now larger than partition",
            "sudo growpart /dev/nvme0n1 1         # extend partition 1",
            "sudo resize2fs /dev/nvme0n1p1        # ext4",
            "sudo xfs_growfs /                    # XFS: pass the mount point",
            "# with LVM",
            "sudo pvresize /dev/nvme1n1 && sudo lvextend -r -l +100%FREE /dev/vg0/data"
          ]
        },
        followups: [
          "How would you shrink a filesystem, and why is XFS different?",
          "What is the advantage of LVM on cloud VMs, if any?",
          "How would you automate this when disk usage crosses 85%?"
        ]
      },
      // ---------- Permissions and users ----------
      {
        id: "linux-permissions",
        cat: "Permissions and security",
        level: "E",
        q: "Explain Linux file permissions, including setuid, setgid and the sticky bit.",
        a: [
          "Every file has an owner, a group and three permission triplets for user, group and other: read, write, execute. On directories they mean something slightly different: read lists names, write creates and deletes entries, and execute lets you traverse into the directory. That is why you can have permission to a file but still get denied because a parent directory lacks x.",
          "The special bits: setuid on an executable runs it with the file owner's UID (passwd is the classic example, owned by root). setgid on an executable runs it with the file's group; on a directory it makes new files inherit the directory's group, which is great for shared team folders. The sticky bit on a directory, as on /tmp, means only a file's owner can delete or rename it even though everyone can write the directory.",
          "umask controls default permissions for new files, and ACLs (getfacl, setfacl) cover cases the owner-group-other model cannot, like granting one extra user access. From a security view I audit setuid binaries regularly because each one is a privilege escalation surface."
        ],
        code: {
          lang: "bash",
          src: [
            "chmod 2775 /srv/shared && chgrp devs /srv/shared   # setgid shared directory",
            "chmod 1777 /tmp-like-dir                         # sticky bit",
            "find / -xdev -perm -4000 -type f 2>/dev/null       # audit setuid binaries",
            "setfacl -m u:alice:rx /srv/reports && getfacl /srv/reports",
            "namei -l /srv/app/config/app.yml                   # permissions on every path component"
          ]
        },
        followups: [
          "Why does setuid not work on shell scripts?",
          "What are Linux capabilities and how do they replace setuid?",
          "How does umask 027 change new file permissions?"
        ]
      },
      {
        id: "linux-sudo-capabilities",
        cat: "Permissions and security",
        level: "M",
        q: "A process needs to bind port 443 but you don't want it running as root. What are your options?",
        a: [
          "Ports below 1024 traditionally require root, but root is far more than that one privilege. Linux capabilities split root into pieces, and the one I need is CAP_NET_BIND_SERVICE. Under systemd I set User=app plus AmbientCapabilities=CAP_NET_BIND_SERVICE and CapabilityBoundingSet to the same, so the service can bind 443 and nothing else.",
          "Alternatives: setcap cap_net_bind_service=+ep on the binary (works, but it is attached to the file and lost on every upgrade), lowering net.ipv4.ip_unprivileged_port_start (system-wide, so it lets any user grab low ports), running on a high port behind a reverse proxy or load balancer, or systemd socket activation where systemd binds the socket and hands it over. In containers and Kubernetes the usual answer is to listen on 8080 and let the Service or ingress map 443.",
          "The broader principle is least privilege: never run an app as root just to solve one permission problem."
        ],
        code: {
          lang: "ini",
          src: [
            "[Service]",
            "User=web",
            "AmbientCapabilities=CAP_NET_BIND_SERVICE",
            "CapabilityBoundingSet=CAP_NET_BIND_SERVICE",
            "NoNewPrivileges=yes"
          ]
        },
        followups: [
          "How do you see which capabilities a running process has?",
          "What is the difference between permitted, effective and ambient capability sets?",
          "How does this map to securityContext in Kubernetes?"
        ]
      },
      // ---------- Memory ----------
      {
        id: "linux-free-memory",
        cat: "Memory and performance",
        level: "E",
        q: "free shows almost no free memory on a server. Is that a problem?",
        a: [
          "Usually not. Linux uses otherwise idle RAM as page cache for file data, because unused memory is wasted memory. That cache is reclaimable, so the number I look at is 'available', not 'free'. available estimates how much could be given to applications without swapping, counting reclaimable cache and slab.",
          "It becomes a problem when available is low and you see signs of pressure: swap in and out activity in vmstat (si and so columns), major page faults climbing, kswapd burning CPU, memory pressure stall information in /proc/pressure/memory going up, or the OOM killer appearing in dmesg.",
          "So my answer to a ticket that says 'server has no free memory' is to check available and PSI, and if they are fine, close it and explain page cache."
        ],
        code: {
          lang: "bash",
          src: [
            "free -h                         # read the 'available' column",
            "vmstat 1 5                      # si/so = swap in/out per second",
            "cat /proc/pressure/memory       # PSI: time stalled waiting for memory",
            "grep -E 'MemAvailable|Cached|SReclaimable' /proc/meminfo"
          ]
        },
        followups: [
          "What is the difference between buffers and cache?",
          "Should you ever drop caches with echo 3 > /proc/sys/vm/drop_caches?",
          "What is PSI and why is it better than raw utilization?"
        ]
      },
      {
        id: "linux-oom-killer",
        cat: "Memory and performance",
        level: "M",
        q: "Your Java service keeps disappearing with no error in its own logs. How do you confirm the OOM killer and what do you do about it?",
        a: [
          "No application log, no stack trace, just gone: that smells like SIGKILL, and the usual sender is the kernel OOM killer. I check dmesg or journalctl -k for 'Out of memory: Killed process' or 'oom-kill'. The log shows the victim, its RSS, and whether it was a system-wide OOM or a cgroup limit (the line mentions the memory cgroup). Under systemd, systemctl status will show the main process exited with signal KILL, and newer systemd versions report the oom-kill result explicitly.",
          "Next I work out why. If it is a cgroup OOM, the service hit its own MemoryMax or container limit, so either the limit is too low or the app is leaking. For the JVM specifically, heap is only part of the footprint: metaspace, thread stacks, direct buffers and the JIT all add up, so I size the heap as a percentage of the limit (MaxRAMPercentage) and leave headroom. If it is a system-wide OOM, something else on the box is hogging memory and the victim chosen by oom_score might not even be the culprit.",
          "Fixes in order of preference: fix the leak or right-size the limit, give the box more memory or fewer co-located services, protect critical processes with OOMScoreAdjust, and consider systemd-oomd or earlyoom to act on pressure before the kernel's last-resort OOM. I do not disable overcommit or the OOM killer as a fix."
        ],
        code: {
          lang: "bash",
          src: [
            "journalctl -k --since '1 hour ago' | grep -iE 'oom|killed process'",
            "systemctl show linkly -p Result -p ExecMainStatus",
            "cat /proc/$(pgrep -f linkly)/oom_score",
            "systemctl show linkly -p MemoryMax -p MemoryCurrent -p MemoryPeak"
          ]
        },
        followups: [
          "How does the kernel choose which process to kill?",
          "Why is a JVM with -Xmx equal to the container limit a bad idea?",
          "What is the difference between memory.max and memory.high in cgroup v2?"
        ]
      },
      {
        id: "linux-swap",
        cat: "Memory and performance",
        level: "M",
        q: "Should production servers have swap? What does swappiness do?",
        a: [
          "My answer is 'it depends, but a small amount is usually helpful'. Swap lets the kernel move cold anonymous pages, things like startup code that never runs again, out of RAM so more is available for page cache and hot data. Without swap, anonymous memory can never be reclaimed, so under pressure the kernel can only evict file cache, which can cause thrashing on executable pages before the OOM killer finally fires.",
          "vm.swappiness biases reclaim between file pages and anonymous pages; a lower value makes the kernel prefer dropping cache over swapping. For latency-sensitive services I keep swap small and swappiness low, and alert on sustained swap-in activity, because a service actively swapping is already degraded.",
          "Context matters: Kubernetes historically required swap off on nodes, and node swap support has since matured as a feature with its own configuration, so on Kubernetes I follow the cluster's chosen policy. Databases often have vendor guidance. zram, compressed swap in RAM, is another option for small instances."
        ],
        followups: [
          "How do you tell if a box is thrashing?",
          "What is the difference between swap usage and swap activity?",
          "How would you add a swap file on a running server?"
        ]
      },
      {
        id: "linux-load-average",
        cat: "Memory and performance",
        level: "E",
        q: "What does load average mean, and is a load of 8 bad?",
        a: [
          "Load average is the exponentially damped average of the number of tasks that are runnable or in uninterruptible sleep, over 1, 5 and 15 minutes. On Linux it includes D-state tasks, so it measures demand for CPU plus some I/O waiting, not CPU utilization.",
          "Whether 8 is bad depends on the CPU count. On a 16-core box a load of 8 is half-busy; on a 2-core box it means tasks are queuing. I compare it to nproc, and I look at the trend: 1-minute much higher than 15-minute means it is spiking now.",
          "Because it mixes CPU and I/O, high load with low CPU usage points at D-state tasks waiting on disk or network storage. I then check vmstat for the r (runnable) and b (blocked) columns, iowait, and PSI in /proc/pressure/cpu and io, which give a much more direct answer to 'are tasks actually being delayed'."
        ],
        code: {
          lang: "bash",
          src: [
            "uptime; nproc",
            "vmstat 1 5          # r = runnable queue, b = blocked, wa = iowait",
            "cat /proc/pressure/cpu /proc/pressure/io"
          ]
        },
        followups: [
          "Why can load be high while CPU is 5% used?",
          "What is steal time and why does it matter on cloud VMs?",
          "Would you alert on load average?"
        ]
      },
      {
        id: "linux-server-slow",
        cat: "Troubleshooting scenarios",
        level: "M",
        q: "Scenario: you get paged that a Linux server is 'slow'. Walk me through your first 60 seconds.",
        a: [
          "I clarify what slow means (latency for users, a batch taking longer, SSH itself lagging) and check whether it is one box or many, because a fleet-wide slowdown points at a dependency, not this host. Then I run a fast USE-method sweep: utilization, saturation and errors for CPU, memory, disk and network.",
          "uptime for load trend, dmesg or journalctl -k for OOM kills, disk errors or network resets, vmstat 1 for run queue, swap activity and iowait, mpstat -P ALL to spot one hot core (a single-threaded bottleneck), pidstat 1 to see which process uses CPU, iostat -xz 1 for disk utilization and await, free -m for available memory, sar -n DEV and sar -n TCP,ETCP for network throughput and retransmits, and top or htop to confirm. That list is roughly the well-known 60-second checklist from Netflix's performance team.",
          "Each output either clears a resource or points at one. Once I have a suspect I go deeper with the right tool: perf or a flame graph for CPU, iotop and the app's own I/O patterns for disk, ss for connection states, and the application's metrics and logs. I also check what changed recently: deploys, config pushes, cron jobs, backups, noisy neighbours, because most incidents follow a change."
        ],
        steps: [
          "Scope it: one host or many, what symptom, since when, what changed.",
          "uptime and dmesg: load trend and kernel errors such as OOM or I/O errors.",
          "vmstat 1: runnable queue, blocked tasks, swap, iowait, steal.",
          "mpstat and pidstat: which CPUs and which processes are busy.",
          "iostat -xz 1: disk utilization, queue and latency.",
          "free and PSI: memory availability and pressure.",
          "sar -n DEV and TCP,ETCP: network throughput, errors, retransmits.",
          "Drill down on the suspect resource and correlate with recent changes."
        ],
        code: {
          lang: "bash",
          src: [
            "uptime; dmesg -T | tail -20",
            "vmstat 1 5; mpstat -P ALL 1 3; pidstat 1 3",
            "iostat -xz 1 3; free -m",
            "sar -n DEV 1 3; sar -n TCP,ETCP 1 3",
            "ss -s; top -o %CPU"
          ]
        },
        followups: [
          "iostat shows 100% util on an NVMe device. Is the disk saturated?",
          "How would you produce a CPU flame graph for a running process?",
          "What is the USE method and what is RED?"
        ]
      },
      // ---------- Networking ----------
      {
        id: "linux-networking-commands",
        cat: "Networking",
        level: "E",
        q: "Which networking commands do you use day to day, and what do you use each for?",
        a: [
          "The iproute2 family replaced the old net-tools. ip addr and ip link show interfaces and addresses, ip route shows routing (ip route get 10.0.3.4 tells me exactly which route and source address a packet would use), and ss replaces netstat for sockets: ss -ltnp shows listening TCP ports and the owning process, ss -tan state established shows live connections.",
          "For name resolution I use dig (or resolvectl query on systemd-resolved hosts) and check /etc/resolv.conf and nsswitch, remembering that getent hosts follows the real resolver path including /etc/hosts while dig does not. For reachability I use ping, then traceroute or mtr to see where packets die, and nc -vz host port or curl -v to test a TCP or HTTP path.",
          "When those do not explain it, tcpdump on the relevant interface shows the truth: whether SYNs leave, whether SYN-ACKs come back, whether there are resets. And I check host firewalls with nft list ruleset or iptables -S, plus the cloud security groups, which do not show up on the host at all."
        ],
        code: {
          lang: "bash",
          src: [
            "ip -br addr; ip route; ip route get 10.0.3.4",
            "ss -ltnp; ss -tan state established '( dport = :5432 )'",
            "dig +short api.internal; getent hosts api.internal",
            "nc -vz db.internal 5432; curl -sv https://api.internal/healthz -o /dev/null",
            "sudo tcpdump -ni eth0 'tcp port 5432 and tcp[tcpflags] & (tcp-syn|tcp-rst) != 0'"
          ]
        },
        followups: [
          "Why might dig resolve a name but your app cannot?",
          "What does a TCP RST versus a timeout tell you?",
          "How do you see which process owns a port?"
        ]
      },
      {
        id: "linux-time-wait-ports",
        cat: "Networking",
        level: "H",
        q: "A service making many outbound HTTP calls starts failing with 'cannot assign requested address'. Explain and fix it.",
        a: [
          "That error is EADDRNOTAVAIL on connect, which usually means ephemeral port exhaustion. Each outbound TCP connection to the same destination IP and port needs a unique local port, and the default ephemeral range in net.ipv4.ip_local_port_range is around 28 thousand ports. A client that opens a new connection per request and closes it leaves each socket in TIME_WAIT for 60 seconds on the side that closed first, so a few hundred requests per second to one backend can exhaust the range.",
          "I confirm with ss -tan state time-wait counted per destination, and ss -s for totals. The real fix is connection reuse: HTTP keep-alive and a properly sized connection pool in the client, which removes the churn entirely. That is almost always a code or config fix in the HTTP client.",
          "Mitigations if I need breathing room: widen ip_local_port_range, enable net.ipv4.tcp_tw_reuse (safe for outbound connections and on by default for loopback in recent kernels), spread traffic over more destination IPs, or add source IPs. I would never use the old tcp_tw_recycle, which broke clients behind NAT and was removed from the kernel. In Kubernetes, the same issue shows up as SNAT port exhaustion on nodes or NAT gateways."
        ],
        code: {
          lang: "bash",
          src: [
            "ss -s",
            "ss -tan state time-wait | awk 'NR>1 {print $4}' | sort | uniq -c | sort -rn | head",
            "sysctl net.ipv4.ip_local_port_range net.ipv4.tcp_tw_reuse"
          ]
        },
        followups: [
          "Why does TIME_WAIT exist at all?",
          "Which side of the connection ends up in TIME_WAIT?",
          "How does this show up behind a cloud NAT gateway?"
        ]
      },
      {
        id: "linux-cant-ssh",
        cat: "Troubleshooting scenarios",
        level: "M",
        q: "Scenario: you suddenly can't SSH into a production VM. How do you work through it?",
        a: [
          "First I read the exact error, because it tells me the layer. A timeout means packets are not getting there or back: network, security group, NACL, host firewall, or the VM is down. Connection refused means the host is reachable but nothing listens on 22, so sshd is dead or on another port. Permission denied (publickey) means sshd is fine and authentication failed. A hang after connecting usually means DNS reverse lookup in sshd, a full disk, or an overloaded box.",
          "I run ssh -vvv to see how far it gets, and nc -vz host 22 to test the TCP path. For timeouts I check the cloud side: instance state and status checks, security group and NACL rules, route tables, whether my own IP changed, and whether a recent firewall or fail2ban change blocked me. For auth failures I check that I use the right user and key, that the key is in authorized_keys, and the classic permissions problem: sshd refuses keys if the home directory, .ssh or authorized_keys are group or world writable.",
          "If I cannot get in at all, I use the out-of-band path: AWS Systems Manager Session Manager or EC2 Instance Connect, the GCP or Azure serial console, or as a last resort stopping the instance and attaching its root volume to a rescue instance to fix sshd_config, the disk or authorized_keys. Afterwards I make sure out-of-band access exists everywhere so the next incident does not depend on SSH."
        ],
        code: {
          lang: "bash",
          src: [
            "ssh -vvv -i ~/.ssh/prod.pem ec2-user@10.0.1.20",
            "nc -vz 10.0.1.20 22",
            "# on the box, via console",
            "systemctl status sshd; sshd -t           # test config syntax",
            "journalctl -u sshd -n 50",
            "ls -ld ~ ~/.ssh ~/.ssh/authorized_keys   # expect 755 or tighter, 700, 600",
            "df -h /; df -i /"
          ]
        },
        followups: [
          "Why can a full disk stop SSH logins?",
          "How would you replace SSH access with something auditable?",
          "What does UseDNS do in sshd_config?"
        ]
      },
      {
        id: "linux-ssh-hardening",
        cat: "Permissions and security",
        level: "M",
        q: "How do you harden SSH on a fleet of servers, and what are SSH certificates?",
        a: [
          "Baseline: key-based auth only (PasswordAuthentication no, KbdInteractiveAuthentication no), PermitRootLogin no, a restricted AllowGroups, modern ciphers and key types (ed25519), and the config managed by Ansible or baked into the image, not hand-edited. Network access to port 22 only from a bastion or VPN range, and fail2ban or equivalent where it is exposed.",
          "The bigger problem at scale is key management: authorized_keys files scattered across hundreds of hosts, keys of people who left years ago. SSH certificates solve that. You run an SSH CA, servers trust the CA public key via TrustedUserCAKeys, and users get short-lived certificates (for example 8 hours) signed after they log in through SSO. Revocation is mostly unnecessary because certs expire, and host certificates remove trust-on-first-use prompts.",
          "In cloud environments I increasingly avoid inbound SSH entirely: Session Manager or a similar identity-aware proxy gives shell access through IAM, records sessions and needs no open port. Tools like Teleport or HashiCorp Vault's SSH secrets engine implement the CA model if you still want SSH."
        ],
        code: {
          lang: "bash",
          src: [
            "# sign a user key, valid 8h, for principal 'deploy'",
            "ssh-keygen -s ca_key -I alice@corp -n deploy -V +8h ~/.ssh/id_ed25519.pub",
            "# sshd_config on servers",
            "# TrustedUserCAKeys /etc/ssh/user_ca.pub",
            "# PasswordAuthentication no",
            "# PermitRootLogin no",
            "sshd -T | grep -Ei 'passwordauth|permitroot|trustedusercakeys'"
          ]
        },
        followups: [
          "How does a bastion host or ProxyJump work?",
          "What is agent forwarding and why is it risky?",
          "How do you rotate the SSH CA key?"
        ]
      },
      // ---------- Logs, cron, operations ----------
      {
        id: "linux-logs-journald",
        cat: "Processes and systemd",
        level: "E",
        q: "Where do logs live on a modern Linux system, and how do you query them efficiently?",
        a: [
          "On systemd distributions the journal is the primary sink: stdout and stderr of every unit, kernel messages and syslog calls all land in journald, stored as structured binary data under /var/log/journal if persistent storage is enabled (otherwise in /run, lost at reboot). Many distros also forward to rsyslog, which writes classic text files like /var/log/syslog or /var/log/messages, and applications often write their own files under /var/log.",
          "journalctl is powerful because the entries are indexed: -u for a unit, -b for this boot or -b -1 for the previous, --since and --until for time ranges, -p err for priority, -k for kernel only, -f to follow, and -o json when I want to pipe into jq. I cap journal size with SystemMaxUse in journald.conf so it never fills the disk.",
          "On servers I treat local logs as a buffer only. A shipper such as Fluent Bit, Vector or the OpenTelemetry Collector sends them to central storage like Loki, Elasticsearch or a cloud logging service, so logs survive the instance and can be searched across the fleet."
        ],
        code: {
          lang: "bash",
          src: [
            "journalctl -u nginx --since '10 min ago' -p warning",
            "journalctl -b -1 -k                    # kernel log from previous boot",
            "journalctl -o json -u linkly | jq -r '.MESSAGE' | tail",
            "journalctl --disk-usage; sudo journalctl --vacuum-size=500M"
          ]
        },
        followups: [
          "How do you make the journal persistent across reboots?",
          "What does logrotate do and how is it triggered?",
          "Why ship logs off the host instead of keeping them local?"
        ]
      },
      {
        id: "linux-cron-vs-timers",
        cat: "Processes and systemd",
        level: "E",
        q: "A cron job works when you run it by hand but not from cron. Why, and would you use a systemd timer instead?",
        a: [
          "The usual reason is environment. cron runs with a minimal PATH (often just /usr/bin:/bin), no login shell profile, a different working directory and often a different user. So commands that rely on PATH, on variables from .bashrc, on relative paths or on an ssh-agent fail. Percent signs in crontab lines are also special and must be escaped, which surprises people. And output goes to local mail, so failures are silent.",
          "Fixes: use absolute paths, set PATH and SHELL at the top of the crontab, cd explicitly in the script, redirect output to a log or logger, and use flock to stop overlapping runs.",
          "For new jobs I prefer systemd timers. Each run is a service unit, so I get journal logging, exit status in systemctl status, resource limits, dependencies, randomized delays to avoid thundering herds across a fleet, and Persistent=true to catch up on runs missed while the machine was off. The trade-off is two files instead of one line."
        ],
        code: {
          lang: "ini",
          src: [
            "# /etc/systemd/system/backup.timer",
            "[Timer]",
            "OnCalendar=*-*-* 02:30:00",
            "RandomizedDelaySec=15m",
            "Persistent=true",
            "",
            "[Install]",
            "WantedBy=timers.target",
            "",
            "# systemctl list-timers ; journalctl -u backup.service"
          ]
        },
        followups: [
          "How would you prevent two runs of the same job overlapping?",
          "How do you schedule jobs across a fleet without all of them firing at once?",
          "Where would you run scheduled jobs in a Kubernetes world?"
        ]
      },
      {
        id: "linux-high-cpu-process",
        cat: "Troubleshooting scenarios",
        level: "H",
        q: "Scenario: one process is pinned at 100% CPU and the app is timing out. How do you find out what it is doing?",
        a: [
          "First I check whether it is user time or system time with pidstat -u -p PID 1 and top's per-thread view (top -H -p PID). High user time means the application code is busy: a hot loop, regex backtracking, GC, serialization. High system time means it is hammering the kernel: syscalls, lock contention, page faults.",
          "For user time I sample the stack. perf top -p PID gives a live view of hot functions; perf record -g plus a flame graph gives a picture I can share. For managed runtimes I use the runtime's tools because perf needs symbol help: jstack or async-profiler for Java, py-spy for Python, pprof for Go. For a Java process I map the hot thread ID from top -H (convert to hex) to the nid in a jstack dump.",
          "For system time I use strace -c -f -p PID for a short burst to count syscalls (it slows the process, so briefly) or perf trace, which is lighter. Common culprits: polling loops calling epoll or futex at high rates, tiny reads and writes, or excessive stat calls. Once I have a hypothesis I correlate with recent deploys and fix in the code; restarting only buys time."
        ],
        code: {
          lang: "bash",
          src: [
            "top -H -p 4321                         # per-thread CPU",
            "pidstat -u -t -p 4321 1 5              # user vs system per thread",
            "sudo perf top -p 4321",
            "sudo perf record -F 99 -g -p 4321 -- sleep 30 && sudo perf script > out.perf",
            "sudo strace -c -f -p 4321 -- sleep 5 2>&1 | head -30   # short burst only",
            "py-spy dump --pid 4321                 # Python stacks without restarting"
          ]
        },
        followups: [
          "Why does strace slow a process down so much, and what is the lighter alternative?",
          "What is eBPF and which bcc or bpftrace tools would you use here?",
          "How do you profile a process inside a container from the host?"
        ]
      },
      {
        id: "linux-disk-io-slow",
        cat: "Troubleshooting scenarios",
        level: "H",
        q: "Scenario: database queries suddenly got slow and iowait is high. How do you prove it is the disk and find the cause?",
        a: [
          "iostat -xz 1 is my first look. For each device I read r/s and w/s, the throughput, r_await and w_await (average latency in ms including queueing) and aqu-sz (queue depth). Latency is the key signal: an SSD that normally answers in under a millisecond now showing 50 ms awaits is a problem regardless of what %util says, because %util is misleading on devices that serve many requests in parallel.",
          "Then who is doing the I/O: iotop or pidstat -d shows per-process reads and writes. Often it is not the database at all: a backup job, a log shipper, a find from updatedb, or another tenant. On cloud block storage I check whether I hit the volume's provisioned IOPS or throughput limit or ran out of burst credits (gp2 style burst buckets were a famous cause), which shows up as a flat ceiling in the provider's metrics.",
          "If the device is fine and the database is just doing more I/O, the cause is upstream: a missing index forcing full scans, a cache that no longer fits in memory after data growth, or checkpoint and vacuum activity. Fixes range from rescheduling the noisy job and moving to provisioned IOPS, to query fixes and more RAM."
        ],
        code: {
          lang: "bash",
          src: [
            "iostat -xz 1 5                 # r_await, w_await, aqu-sz per device",
            "sudo iotop -oPa                # accumulated I/O by process",
            "pidstat -d 1 5",
            "cat /proc/pressure/io",
            "sudo biolatency 1 5            # bcc tool: I/O latency histogram, if installed"
          ]
        },
        followups: [
          "Why is %util misleading on NVMe and cloud volumes?",
          "How do burst credits work on cloud block storage?",
          "What is the difference between iowait and actual disk saturation?"
        ]
      },
      {
        id: "linux-namespaces-cgroups",
        cat: "Memory and performance",
        level: "H",
        q: "Explain namespaces and cgroups. How would you inspect them for a running container from the host?",
        a: [
          "Namespaces control what a process can see: PID, mount, network, UTS (hostname), IPC, user and cgroup namespaces, plus time. A container is just a process tree whose namespaces differ from the host's. cgroups control what a process can use: CPU, memory, I/O and PID count limits and accounting. Modern distros use cgroup v2, a single unified hierarchy under /sys/fs/cgroup.",
          "From the host, a container is visible as normal processes. I find its PID (docker inspect -f '{{.State.Pid}}' or crictl inspect), then lsns -p PID shows its namespaces, and nsenter lets me run host tools inside specific namespaces, for example nsenter -t PID -n to run ss or tcpdump in the container's network namespace with host binaries, which is handy when the image has no tools.",
          "For limits I read /proc/PID/cgroup to find its cgroup path and then the files under /sys/fs/cgroup for that path: memory.max, memory.current, memory.events (oom_kill counter), cpu.max and cpu.stat, where nr_throttled and throttled_usec show CPU throttling. That is how I prove a latency problem is CFS throttling caused by a low CPU limit."
        ],
        code: {
          lang: "bash",
          src: [
            "PID=$(docker inspect -f '{{.State.Pid}}' web)",
            "sudo lsns -p $PID",
            "sudo nsenter -t $PID -n ss -ltnp          # host ss, container netns",
            "CG=$(cut -d: -f3 /proc/$PID/cgroup)",
            "cat /sys/fs/cgroup$CG/memory.max /sys/fs/cgroup$CG/memory.events",
            "cat /sys/fs/cgroup$CG/cpu.max /sys/fs/cgroup$CG/cpu.stat"
          ]
        },
        followups: [
          "What changed between cgroup v1 and v2 that matters for containers?",
          "Why does a CPU limit cause latency even when average usage is low?",
          "What does a user namespace add for security?"
        ]
      },
      {
        id: "linux-package-patching",
        cat: "Permissions and security",
        level: "M",
        q: "How do you keep a fleet of Linux servers patched without causing outages?",
        a: [
          "I separate two models. For mutable fleets, unattended-upgrades on Debian and Ubuntu or dnf-automatic on RHEL-family systems apply security updates automatically, and something like Ansible, AWS Systems Manager Patch Manager or a similar tool rolls the rest in waves: a canary group, then a percentage, with health checks between waves. Kernel and libc updates need a reboot or at least service restarts; needs-restarting on RHEL or needrestart on Debian tells me which processes still map old libraries.",
          "For immutable fleets, which I prefer, I never patch in place. A pipeline rebuilds the base image weekly or on a critical CVE with Packer or the distro's image builder, runs tests, and the autoscaling group or node pool rolls to the new image with surge capacity. Rollback is just the previous image.",
          "Either way I want visibility: an inventory of package versions per host, CVE scanning against it, maintenance windows communicated, and reboots coordinated with load balancers draining first so no user requests get cut. Livepatch services can delay kernel reboots for critical fixes but do not replace them forever."
        ],
        followups: [
          "How do you know which hosts still need a reboot after patching?",
          "How would you handle an urgent kernel CVE across 2000 hosts?",
          "What are the trade-offs of immutable infrastructure for patching?"
        ]
      }
    ]
  },
  // =====================================================================
  // GIT
  // =====================================================================
  {
    id: "git",
    title: "Git",
    blurb: "Git internals, history rewriting, recovery, branching strategy, collaboration hygiene and the repo-level messes you will be asked to clean up.",
    items: [
      // ---------- Internals and fundamentals ----------
      {
        id: "git-object-model",
        cat: "Internals and fundamentals",
        level: "M",
        q: "How does Git store data internally? What are blobs, trees, commits and refs?",
        a: [
          "Git is a content-addressed object store with a thin layer of names on top. A blob holds a file's contents, a tree maps names and modes to blobs and other trees (a directory snapshot), and a commit points to one tree plus zero or more parents, with author, committer and message. Each object is named by the hash of its content, SHA-1 by default, with SHA-256 repositories supported as an opt-in format.",
          "Refs are just files or packed entries mapping a name like refs/heads/main to a commit hash, and HEAD usually points at a branch ref. So a branch is a movable pointer, which is why creating one is instant. A tag is either a lightweight ref or an annotated tag object with its own metadata and optional signature.",
          "Understanding this makes everything else easy to reason about: commits are snapshots not diffs, rebasing creates new commits with new hashes because the parent changed, and 'lost' commits are still in the object store until garbage collection prunes unreachable objects, which is what makes reflog recovery possible."
        ],
        code: {
          lang: "bash",
          src: [
            "git cat-file -t HEAD            # commit",
            "git cat-file -p HEAD            # tree hash, parents, author, message",
            "git cat-file -p HEAD^{tree}     # entries of the root tree",
            "git rev-parse main; cat .git/HEAD"
          ]
        },
        followups: [
          "Why does changing one byte in an old commit change every descendant hash?",
          "What are packfiles and delta compression?",
          "What is a detached HEAD?"
        ]
      },
      {
        id: "git-three-trees",
        cat: "Internals and fundamentals",
        level: "E",
        q: "Explain the working tree, the index and HEAD, and how reset, restore and revert relate to them.",
        a: [
          "Git has three places a file can differ: the working tree (files on disk), the index or staging area (what the next commit will contain), and HEAD (the last commit on the current branch). git add copies working tree to index, git commit turns the index into a commit and moves the branch.",
          "git restore works on files: restore path resets the working tree copy from the index, restore --staged path unstages by resetting the index from HEAD. git reset moves the branch pointer: --soft moves only the branch and keeps index and working tree, the default --mixed also resets the index, and --hard resets everything, discarding uncommitted changes. git revert is different in kind: it creates a new commit that undoes an earlier one, so history is preserved.",
          "The rule I follow: reset and other history rewriting on local or private branches only; revert on anything shared. git switch and git restore were introduced to split up the overloaded git checkout, and I use them because they are harder to misuse."
        ],
        code: {
          lang: "bash",
          src: [
            "git restore app.py               # discard working tree edits",
            "git restore --staged app.py      # unstage, keep edits",
            "git reset --soft HEAD~1          # undo last commit, keep it staged",
            "git reset --hard origin/main     # throw away local work, match remote",
            "git revert a1b2c3d               # new commit undoing a1b2c3d on a shared branch"
          ]
        },
        followups: [
          "How do you undo a git reset --hard?",
          "How do you revert a merge commit?",
          "What does git stash actually store?"
        ]
      },
      // ---------- Branching and integration ----------
      {
        id: "git-merge-vs-rebase",
        cat: "Branching and integration",
        level: "E",
        q: "Merge versus rebase: what is the difference and when do you use each?",
        a: [
          "Merge integrates two lines of history by creating a merge commit with two parents; nothing existing is rewritten, so it is safe on shared branches and preserves the true story of when work diverged. Rebase replays my commits on top of a new base, producing new commits with new hashes and a linear history.",
          "I rebase my own feature branch onto the latest main to keep it current and to get a clean, reviewable series, and I use interactive rebase to squash fixups before review. I never rebase commits other people have based work on, because their history and mine then diverge and they get duplicate commits. The golden rule: do not rewrite public history.",
          "For landing PRs, teams pick a policy: merge commits (full history, noisier graph), squash merge (one commit per PR, easy reverts, loses intermediate commits) or rebase merge (linear, keeps individual commits). I like squash for small PRs in a trunk-based team, and I am fine with any of them as long as it is consistent and enforced in the repo settings."
        ],
        code: {
          lang: "bash",
          src: [
            "git switch feature && git fetch origin",
            "git rebase origin/main            # replay my commits on latest main",
            "git rebase -i origin/main         # squash, reorder, reword before review",
            "git push --force-with-lease       # safe force push after rewriting my branch"
          ]
        },
        followups: [
          "Why --force-with-lease instead of --force?",
          "What does git pull --rebase do and should it be the default?",
          "How does rerere help with repeated rebases?"
        ]
      },
      {
        id: "git-branching-strategies",
        cat: "Branching and integration",
        level: "M",
        q: "Compare GitFlow, GitHub Flow and trunk-based development. Which would you choose for a team doing continuous delivery?",
        a: [
          "GitFlow has long-lived develop and main branches plus feature, release and hotfix branches. It fits software shipped in versioned releases with several supported versions, but for a web service it adds merge overhead and delays integration, which is where bugs hide.",
          "GitHub Flow is simpler: main is always deployable, every change goes through a short-lived branch and a pull request, and merging means deploying. Trunk-based development pushes that further: branches live hours or a day or two, everyone integrates into main at least daily, and unfinished work hides behind feature flags rather than living on branches.",
          "For continuous delivery I choose trunk-based or GitHub Flow with short-lived branches, required CI checks, branch protection, and feature flags for incomplete features. DORA research consistently links trunk-based practices to higher delivery performance. I would keep release branches only if we must support older versions, for example a mobile app or an on-prem product, and cut them from main rather than merging back and forth."
        ],
        followups: [
          "How do feature flags replace long-lived branches, and what is their cost?",
          "How do you handle a hotfix in trunk-based development?",
          "What would make you choose GitFlow?"
        ]
      },
      {
        id: "git-merge-conflicts",
        cat: "Branching and integration",
        level: "E",
        q: "How do you resolve merge conflicts, and how do you reduce how often they happen?",
        a: [
          "When a merge or rebase stops on a conflict, git status lists the conflicted files. I open each one, understand both sides rather than blindly picking mine or theirs, and edit to the correct combined result. Setting merge.conflictStyle to zdiff3 shows the common ancestor too, which makes it much clearer what each side actually changed. Then I run the tests, git add the files and continue the merge or rebase.",
          "Useful tools: git checkout --ours or --theirs for files where one side wins entirely (note the meanings swap during a rebase, because 'ours' is the branch being rebased onto), git mergetool or the IDE's three-way merge view, and git log --merge to see the commits that touched the conflicted paths. If it goes wrong, git merge --abort or git rebase --abort returns to the starting point.",
          "To reduce conflicts: small PRs merged quickly, rebasing or merging main into long branches often, agreeing on formatters so whitespace does not conflict, avoiding giant shared files like a single routes file everyone edits, and enabling rerere so Git remembers resolutions you repeat."
        ],
        code: {
          lang: "bash",
          src: [
            "git config --global merge.conflictStyle zdiff3",
            "git config --global rerere.enabled true",
            "git status                       # list conflicted paths",
            "git checkout --theirs package-lock.json && npm install   # then regenerate",
            "git add . && git rebase --continue"
          ]
        },
        followups: [
          "Why do 'ours' and 'theirs' flip during a rebase?",
          "How do you handle conflicts in lockfiles?",
          "What is a semantic conflict that Git cannot detect?"
        ]
      },
      {
        id: "git-cherry-pick",
        cat: "Branching and integration",
        level: "M",
        q: "When would you use cherry-pick, and what problems can it cause?",
        a: [
          "cherry-pick applies the change introduced by a specific commit onto my current branch as a new commit. The classic use is backporting a fix: the fix lands on main, then I cherry-pick it to release/2.3 so the patch release gets it without pulling in unrelated features. I use -x so the new commit message records the original hash, which makes the link auditable.",
          "Problems: the result is a different commit with a different hash, so Git does not know the two are the same change. If both branches are later merged you can get duplicate-looking commits or conflicts. Cherry-picking a commit that depends on earlier commits can fail or, worse, apply cleanly but be semantically broken. And cherry-picking a merge commit needs -m to say which parent is the mainline.",
          "My rule is fix on main first and cherry-pick outward to release branches, never the reverse, so main never misses a fix. For many commits I cherry-pick a range or reconsider whether a rebase or a proper release branch strategy is what is really needed."
        ],
        code: {
          lang: "bash",
          src: [
            "git switch release/2.3",
            "git cherry-pick -x 9f8e7d6",
            "git cherry-pick -x A..B            # range, excludes A",
            "git cherry-pick --continue         # after resolving conflicts"
          ]
        },
        followups: [
          "How would you find which release branches are missing a given fix?",
          "What does git cherry or git log --cherry-pick show?",
          "How do you cherry-pick a merge commit?"
        ]
      },
      // ---------- Recovery and history rewriting ----------
      {
        id: "git-reflog-recovery",
        cat: "Recovery and history",
        level: "M",
        q: "Scenario: a teammate ran git reset --hard and lost two days of commits. Can you get them back?",
        a: [
          "Almost certainly yes, if the commits were ever committed and it was recent. The reflog records every position HEAD and each branch has pointed to locally, including before the reset. git reflog shows entries like HEAD@{3}: commit: add rate limiter. I find the last good entry and create a branch there, or reset the branch back to it.",
          "Reflog entries are kept for a while (by default 90 days for reachable entries and 30 for unreachable ones) and objects are only deleted when gc prunes them, so speed matters but there is usually plenty of time. If the reflog itself is gone, for example a fresh clone, git fsck --lost-found or --unreachable can list dangling commits to inspect.",
          "Uncommitted changes are a different story. If they were never staged, reset --hard really destroyed them. If they were staged with git add, the blobs exist as dangling objects and fsck can find them, one file at a time with no names. That is the lesson I teach afterwards: commit often on a branch, even WIP commits, because committed work is nearly impossible to lose."
        ],
        code: {
          lang: "bash",
          src: [
            "git reflog -20",
            "git branch rescue HEAD@{4}        # or the hash shown in the reflog",
            "git log --oneline rescue -5       # verify",
            "git reset --hard rescue           # if you want the branch back where it was",
            "git fsck --lost-found             # if the reflog does not help"
          ]
        },
        followups: [
          "Is the reflog shared when you push?",
          "How would you recover a deleted branch that was pushed and then deleted on the remote?",
          "What does git gc do and when does it run?"
        ]
      },
      {
        id: "git-undo-pushed-commit",
        cat: "Recovery and history",
        level: "E",
        q: "Scenario: a bad commit was pushed to main and is now in production. How do you undo it?",
        a: [
          "On a shared branch I use git revert, which adds a new commit that applies the inverse of the bad one. History stays intact, nobody else's clone breaks, and the revert goes through the normal PR and pipeline so it is tested and deployed like any change. For a bad merge commit I use git revert -m 1 to keep the mainline parent.",
          "I do not reset and force push main: it rewrites shared history, breaks everyone who pulled, and branch protection should block it anyway. The exception is a secret leaked in a commit that was pushed minutes ago, and even then rotating the secret matters more than the rewrite.",
          "Operationally, the fastest mitigation may not be Git at all: redeploy the previous artifact, or turn off the feature flag, then revert in Git calmly. One gotcha with reverting a merge: if you later want to re-merge that branch, Git thinks those commits are already in, so you must revert the revert first."
        ],
        code: {
          lang: "bash",
          src: [
            "git revert --no-edit 3c4d5e6",
            "git revert -m 1 7a8b9c0          # undo a merge, keep first parent",
            "git push origin HEAD:refs/heads/revert-bad-change   # then open a PR"
          ]
        },
        followups: [
          "What does -m 1 mean when reverting a merge?",
          "Why is redeploying the previous artifact often faster than a revert?",
          "How do you re-land a feature after reverting its merge?"
        ]
      },
      {
        id: "git-secret-in-history",
        cat: "Recovery and history",
        level: "H",
        q: "Scenario: someone committed an AWS access key and pushed it to GitHub three days ago. What do you do?",
        a: [
          "First and most important: assume it is compromised and revoke it now. Bots scrape public pushes within minutes, and even in a private repo every clone and fork has it. I deactivate and delete the key in IAM, issue a new one through the proper secret store, and check CloudTrail for any use of the old key since the commit, looking for unexpected regions, new IAM users, or EC2 instances spun up for mining.",
          "Only then do I clean history, because removing it from Git does not un-leak it. I use git filter-repo (the maintained replacement for filter-branch; BFG is an alternative) to remove the file or replace the string across all commits, force push all branches and tags, and coordinate with the team to re-clone, since old clones still have it. On GitHub, cached views and pull request refs may still expose the old commits, so I contact support to purge them if needed.",
          "Prevention: secret scanning with push protection on the hosting side, a pre-commit hook such as gitleaks, short-lived credentials via OIDC federation in CI so there are no long-lived keys to leak, and .gitignore for env files. I would write it up as a blameless incident because the system let it happen."
        ],
        steps: [
          "Revoke and rotate the credential immediately.",
          "Audit usage of the leaked credential (CloudTrail or the provider's logs).",
          "Rewrite history with git filter-repo to remove the secret.",
          "Force push all refs and have everyone re-clone.",
          "Ask the host to purge cached refs if the repo was public.",
          "Add push protection, pre-commit scanning and short-lived credentials."
        ],
        code: {
          lang: "bash",
          src: [
            "# after rotating the key",
            "pip install git-filter-repo",
            "git clone --mirror git@github.com:acme/app.git && cd app.git",
            "echo 'AKIAXXXXXXXXXXXXXXXX==>REMOVED' > ../replacements.txt",
            "git filter-repo --replace-text ../replacements.txt",
            "git push --force --mirror"
          ]
        },
        followups: [
          "Why is rotating more important than rewriting history?",
          "How would OIDC in CI remove this class of problem?",
          "How do you stop this happening at commit time?"
        ]
      },
      {
        id: "git-interactive-rebase",
        cat: "Recovery and history",
        level: "M",
        q: "How do you clean up a messy feature branch before review?",
        a: [
          "Interactive rebase. git rebase -i origin/main opens the list of my commits; I can reorder them, squash or fixup small 'fix typo' commits into the commit they belong to, reword messages, drop accidental commits, or edit a commit to split it in two. The goal is a series where each commit builds, passes tests and tells one part of the story.",
          "A habit that makes this painless: when I fix something from an earlier commit, I run git commit --fixup with that commit's hash, and later git rebase -i --autosquash puts the fixups in the right place automatically. With rebase.autoSquash enabled it happens by default.",
          "After rewriting I push with --force-with-lease so I do not clobber anything a colleague pushed to the branch meanwhile. If the team squash-merges PRs anyway, this matters less for main, but it still makes review much easier."
        ],
        code: {
          lang: "bash",
          src: [
            "git commit --fixup a1b2c3d",
            "git rebase -i --autosquash origin/main",
            "git push --force-with-lease"
          ]
        },
        followups: [
          "How do you split one commit into two?",
          "What does --update-refs do with stacked branches?",
          "When should you not rewrite a branch?"
        ]
      },
      {
        id: "git-bisect",
        cat: "Recovery and history",
        level: "M",
        q: "Scenario: a performance regression appeared somewhere in the last 300 commits. How do you find the culprit?",
        a: [
          "git bisect does a binary search over history. I mark a known good commit (say the last release tag) and a known bad one (HEAD), Git checks out the midpoint, I test and mark it good or bad, and in about log2(300), so nine steps, it names the first bad commit.",
          "The real power is git bisect run with a script that exits 0 for good, 1 to 127 for bad (except 125) and 125 for 'cannot test this commit, skip it'. For a performance regression the script builds, runs a benchmark and compares against a threshold, so the whole search runs unattended. Flaky tests are the enemy here; I make the check deterministic or repeat it.",
          "With merge-heavy history bisect may land on a merge commit; --first-parent restricts it to the mainline so it identifies the PR that introduced the problem. When done, git bisect reset returns me to where I started."
        ],
        code: {
          lang: "bash",
          src: [
            "git bisect start --first-parent",
            "git bisect bad HEAD",
            "git bisect good v2.14.0",
            "git bisect run ./scripts/bench-check.sh   # exit 0 good, 1 bad, 125 skip",
            "git bisect log > bisect.log && git bisect reset"
          ]
        },
        followups: [
          "What should the script do if the build fails at some commit?",
          "How do you bisect when the bug only shows up in production?",
          "Why does --first-parent help in a merge-commit workflow?"
        ]
      },
      // ---------- Collaboration and security ----------
      {
        id: "git-hooks",
        cat: "Collaboration and security",
        level: "M",
        q: "What are Git hooks, and how do you enforce standards across a team when hooks are not committed by default?",
        a: [
          "Hooks are scripts Git runs at points in its workflow: client-side ones like pre-commit, commit-msg and pre-push, and server-side ones like pre-receive and update on self-hosted servers. They live in .git/hooks, which is not versioned, so you cannot force them on anyone by committing them.",
          "To share them I use a framework: the pre-commit framework with a committed .pre-commit-config.yaml, Husky in JavaScript projects, or lefthook, or set core.hooksPath to a versioned directory. Typical checks are formatters, linters, gitleaks for secrets, and a commit message check for Conventional Commits.",
          "But client-side hooks are a convenience, not enforcement: anyone can skip them with --no-verify. Real enforcement lives on the server side: CI runs the same checks as required status checks, branch protection or rulesets require reviews and passing checks, and the hosting platform's push protection blocks secrets. I keep hooks fast, a couple of seconds, or developers will disable them."
        ],
        code: {
          lang: "yaml",
          src: [
            "# .pre-commit-config.yaml",
            "repos:",
            "  - repo: https://github.com/pre-commit/pre-commit-hooks",
            "    rev: v5.0.0",
            "    hooks:",
            "      - id: trailing-whitespace",
            "      - id: check-added-large-files",
            "  - repo: https://github.com/gitleaks/gitleaks",
            "    rev: v8.21.2",
            "    hooks:",
            "      - id: gitleaks",
            "# pin rev to the current release tags when you adopt this"
          ]
        },
        followups: [
          "Why are client-side hooks not a security control?",
          "How would you run the same checks in CI without duplicating config?",
          "What does a pre-receive hook let you enforce?"
        ]
      },
      {
        id: "git-signed-commits",
        cat: "Collaboration and security",
        level: "M",
        q: "Why sign commits, and how would you roll out signing in an organization?",
        a: [
          "Git author and committer fields are just text; anyone can commit as anyone. Signing ties a commit or tag to a key the person controls, so a platform can show it as verified and branch rules can require it. It is one piece of supply chain integrity, alongside protected branches, reviews and signed build artifacts.",
          "There are three options. GPG is the traditional one but key management is painful. SSH signing, supported since Git 2.34, reuses the SSH keys developers already have: set gpg.format to ssh and user.signingkey to the public key path, and upload it to the hosting platform as a signing key. Sigstore's gitsign does keyless signing with short-lived certificates tied to your OIDC identity, which avoids long-lived keys entirely.",
          "For rollout I would start with SSH signing because the friction is lowest, document a one-time setup, enable vigilant mode so unsigned commits are flagged, then require signed commits via a ruleset on protected branches once adoption is high. Squash merges and web UI commits are signed by the platform, so they keep working. I would also sign release tags, since those are what deploy pipelines trust."
        ],
        code: {
          lang: "bash",
          src: [
            "git config --global gpg.format ssh",
            "git config --global user.signingkey ~/.ssh/id_ed25519.pub",
            "git config --global commit.gpgsign true",
            "git config --global tag.gpgsign true",
            "git log --show-signature -1     # local verification needs gpg.ssh.allowedSignersFile"
          ]
        },
        followups: [
          "Does a signed commit prove the code is safe?",
          "How does verification work locally for SSH signatures?",
          "How does gitsign avoid long-lived keys?"
        ]
      },
      {
        id: "git-code-review-protection",
        cat: "Collaboration and security",
        level: "E",
        q: "How do you protect the main branch in a team repository?",
        a: [
          "On GitHub I use rulesets (or classic branch protection) on main: require a pull request, at least one approving review, approvals from CODEOWNERS for the paths they own, dismissal of stale approvals when new commits are pushed, required status checks that must pass on an up-to-date branch, block force pushes and deletion, and optionally require signed commits and linear history. GitLab has equivalent protected branches and approval rules.",
          "A merge queue is worth adding on busy repos: it tests each PR against the result of the PRs ahead of it, so main does not break from two individually green changes that conflict semantically.",
          "I also keep admin bypass very limited and audited, because a protection rule that admins skip routinely is theatre. And I make the required checks fast, otherwise people push for exceptions."
        ],
        followups: [
          "What problem does a merge queue solve?",
          "How do CODEOWNERS files work?",
          "Who should be allowed to bypass branch rules?"
        ]
      },
      // ---------- Scale: monorepos and large files ----------
      {
        id: "git-monorepo",
        cat: "Scale and repository design",
        level: "H",
        q: "Monorepo or polyrepo? And how do you keep a large monorepo fast in Git and in CI?",
        a: [
          "A monorepo makes atomic cross-project changes, shared tooling, consistent dependency versions and large refactors much easier; you change an API and all its callers in one PR. The costs are Git and CI performance, the need for build tooling that understands the dependency graph, and coarse access control. Polyrepos give clear ownership and independent release cadence, but cross-repo changes need version bumps and coordination, and shared libraries drift.",
          "Keeping Git fast: partial clone (--filter=blob:none) so blobs download on demand, sparse-checkout in cone mode so developers only materialize the directories they work on, the built-in fsmonitor daemon and untracked cache to speed up status, commit-graph and scheduled maintenance via git maintenance start. Scalar, now shipped with Git, turns these on for you.",
          "Keeping CI fast matters more: build only what changed, using path filters for simple cases and graph-aware tools such as Bazel, Nx, Turborepo or Pants for real monorepos, with remote caching so unchanged targets are never rebuilt. In CI clones I use shallow or partial fetches. Without affected-target detection a monorepo's CI time grows linearly with the repo and everyone suffers."
        ],
        code: {
          lang: "bash",
          src: [
            "git clone --filter=blob:none --sparse git@github.com:acme/mono.git",
            "cd mono && git sparse-checkout set services/payments libs/common",
            "git maintenance start",
            "git config core.fsmonitor true"
          ]
        },
        followups: [
          "How do you do code ownership in a monorepo?",
          "How would you detect which services changed in a PR?",
          "What is the difference between a shallow and a partial clone?"
        ]
      },
      {
        id: "git-large-files",
        cat: "Scale and repository design",
        level: "M",
        q: "Someone committed a 2 GB dataset and every clone is now slow. How do you fix it and prevent it?",
        a: [
          "Removing the file in a new commit does not help clones, because history still contains the blob and every clone downloads it. To actually fix it I rewrite history with git filter-repo, for example --strip-blobs-bigger-than 50M or --path data/big.csv --invert-paths, then force push and get everyone to re-clone. That is disruptive, so I schedule it and communicate it. git-sizer helps find which blobs are the problem.",
          "Going forward, large binaries belong in Git LFS or outside Git entirely. LFS stores a small pointer file in the repo and the content on an LFS server, downloaded on checkout; git lfs migrate import can convert existing history. For datasets and ML models, object storage with versioned paths or a tool such as DVC is usually better than LFS.",
          "Prevention: a pre-commit check-added-large-files hook, a server-side push limit (GitHub warns and blocks files over its size limits), and .gitattributes routing known binary types to LFS."
        ],
        code: {
          lang: "bash",
          src: [
            "git-sizer --verbose                        # find the heavy hitters",
            "git filter-repo --strip-blobs-bigger-than 50M",
            "git lfs install && git lfs track '*.psd' && git add .gitattributes",
            "git lfs migrate import --include='*.psd' --everything"
          ]
        },
        followups: [
          "What are the downsides of Git LFS?",
          "How does a partial clone change the large-file story?",
          "How do you coordinate a history rewrite with 50 developers?"
        ]
      },
      {
        id: "git-submodules",
        cat: "Scale and repository design",
        level: "M",
        q: "What are submodules, why do people dislike them, and what are the alternatives?",
        a: [
          "A submodule pins another repository at a specific commit inside your repo. The parent stores only the URL in .gitmodules and the commit hash as a special tree entry. That is useful when you need an exact version of external code that you cannot get as a package.",
          "The pain comes from workflow: clones need --recurse-submodules or the directory is empty, pulling does not update submodules unless configured, people commit inside a detached HEAD and lose work, and a parent commit can reference a submodule commit that was never pushed, breaking everyone else's checkout. CI needs explicit handling and credentials for each submodule repo.",
          "Alternatives: publish the shared code as a versioned package (npm, PyPI, Go modules, Helm charts), which is usually the right answer; git subtree, which copies the code into the parent's history so clones just work; or a monorepo. I keep submodules for rare cases like vendored firmware or Terraform module pins that really need commit-level pinning."
        ],
        code: {
          lang: "bash",
          src: [
            "git clone --recurse-submodules git@github.com:acme/app.git",
            "git submodule update --init --recursive",
            "git config --global submodule.recurse true",
            "git config --global push.recurseSubmodules check   # refuse to push a parent pointing at unpushed submodule commits"
          ]
        },
        followups: [
          "How does git subtree differ from a submodule?",
          "How do you update a submodule to the latest upstream commit?",
          "How would CI authenticate to private submodules?"
        ]
      },
      {
        id: "git-detached-head-lost-work",
        cat: "Internals and fundamentals",
        level: "E",
        q: "What is a detached HEAD, and how do people lose work in that state?",
        a: [
          "Normally HEAD points to a branch, and committing moves that branch forward. Detached HEAD means HEAD points directly to a commit, which happens when you check out a tag, a hash or a remote branch without creating a local branch, and inside submodules and during a rebase. You can look around and even commit.",
          "The trap: commits made while detached are not on any branch. As soon as you switch to another branch nothing refers to them, and they become unreachable and eventually garbage collected. Git warns you about this when you switch away, but people miss the warning.",
          "Fix: before switching away, git switch -c new-branch to keep the work. If you already switched, the reflog still has the commit, so git branch rescue with the hash from the warning or the reflog restores it."
        ],
        code: {
          lang: "bash",
          src: [
            "git switch --detach v2.3.0     # explicit detached checkout",
            "git switch -c hotfix-2.3.1     # keep any commits made here",
            "git reflog | head              # if you already switched away"
          ]
        },
        followups: [
          "Why does CI often run in detached HEAD?",
          "How long until unreachable commits are actually deleted?"
        ]
      },
      {
        id: "git-ci-clone-performance",
        cat: "Scale and repository design",
        level: "M",
        q: "Scenario: CI spends four minutes just cloning the repo on every job. What do you do?",
        a: [
          "First I measure what is slow: object count and size (git count-objects -vH, git-sizer), LFS downloads, submodules, or network to the Git host. Most CI systems default to a full clone, so the quickest win is a shallow clone with --depth 1 or the CI's fetch-depth setting, plus --single-branch. If the job needs history, for example to compute changed files or a version from tags, I fetch only what is needed: depth large enough for the merge base, or a partial clone with --filter=blob:none which keeps full history but downloads file contents lazily.",
          "Then caching: self-hosted runners can keep a reference clone or mirror on local disk and use git clone --reference or git worktree, so each job fetches only new objects. For LFS I cache the LFS objects directory or skip LFS smudge in jobs that do not need the binaries. Sparse-checkout helps in monorepos where a job only needs one directory.",
          "If the repo is genuinely huge because of binaries in history, the real fix is a history cleanup and LFS, but that is a bigger project. I would also check that we are not accidentally fetching all tags and all PR refs."
        ],
        code: {
          lang: "yaml",
          src: [
            "# GitHub Actions",
            "- uses: actions/checkout@v4",
            "  with:",
            "    fetch-depth: 1          # 0 = full history when you need tags",
            "    filter: blob:none       # partial clone if history is needed",
            "    sparse-checkout: |",
            "      services/payments",
            "    lfs: false"
          ]
        },
        followups: [
          "Why can a shallow clone break tools that compute versions from tags?",
          "What is the difference between --depth and --filter?",
          "How would you cache a Git mirror on self-hosted runners?"
        ]
      },
      {
        id: "git-wrong-branch",
        cat: "Recovery and history",
        level: "E",
        q: "Scenario: you made three commits on main locally that should have been on a feature branch, and you have not pushed. Fix it.",
        a: [
          "Since nothing is pushed, this is a cheap fix with no impact on anyone. I create a branch at the current commit so the work is safe there, then move main back to where the remote is, then switch to the new branch and carry on.",
          "Concretely: git branch feature/rate-limit keeps the three commits, git reset --hard origin/main moves local main back (after a git fetch, and only if I have no uncommitted changes I care about; otherwise stash first), and git switch feature/rate-limit. The commits never moved, only the branch pointers did.",
          "If I had already pushed to main and branch protection did not stop me, the answer changes to revert on main plus re-applying the work through a proper PR, because others may have pulled."
        ],
        code: {
          lang: "bash",
          src: [
            "git branch feature/rate-limit",
            "git fetch origin && git reset --hard origin/main",
            "git switch feature/rate-limit"
          ]
        },
        followups: [
          "What if you only wanted to move the last one of the three commits?",
          "How would you do this if you had uncommitted changes too?"
        ]
      }
    ]
  },
  // =====================================================================
  // DOCKER
  // =====================================================================
  {
    id: "docker",
    title: "Docker and containers",
    blurb: "Images, layers, BuildKit, runtime isolation, networking, storage, security and the crash-loop and exit-code debugging that interviews love.",
    items: [
      // ---------- Fundamentals and runtime ----------
      {
        id: "docker-image-vs-container",
        cat: "Fundamentals and runtime",
        level: "E",
        q: "What is the difference between an image and a container, and what actually happens on docker run?",
        a: [
          "An image is an immutable, layered filesystem plus metadata (entrypoint, command, env, exposed ports, user), addressed by a content digest. A container is a running instance of an image: the image layers mounted read-only, a thin writable layer on top, and a process started inside its own namespaces and cgroup.",
          "On docker run, the CLI talks to dockerd over its API. dockerd pulls the image if it is missing, creates the writable layer via the storage driver (overlay2 on most hosts), sets up networking, and hands off to containerd, which uses a shim and runc to create the namespaces and cgroup and exec the entrypoint as PID 1 in the container. runc exits after start; the shim stays as the parent so containers survive a dockerd restart if live-restore is enabled.",
          "The practical consequences: anything written to the container's writable layer disappears when the container is removed, so state belongs in volumes; and many containers can share one image's layers on disk, which is why starting a container is fast and cheap."
        ],
        code: {
          lang: "bash",
          src: [
            "docker image inspect nginx:1.27 --format '{{.RootFS.Layers}}'",
            "docker run -d --name web nginx:1.27",
            "docker diff web            # changes in the writable layer",
            "ps -ef --forest | grep -A2 containerd-shim"
          ]
        },
        followups: [
          "What are containerd, the shim and runc each responsible for?",
          "What is the OCI image and runtime spec?",
          "Why can Kubernetes run Docker-built images without Docker?"
        ]
      },
      {
        id: "docker-namespaces-cgroups",
        cat: "Fundamentals and runtime",
        level: "M",
        q: "Containers are 'just processes'. Explain what isolates them and how that differs from a VM.",
        a: [
          "Isolation comes from kernel features. Namespaces give each container its own view of PIDs, mounts, network stack, hostname, IPC and optionally user IDs. cgroups limit and account CPU, memory, I/O and process count. On top of that Docker drops most Linux capabilities, applies a default seccomp profile that blocks a few dozen risky syscalls, and applies an AppArmor or SELinux profile where available.",
          "A VM virtualizes hardware and runs its own kernel; a container shares the host kernel. That makes containers start in milliseconds with almost no overhead, but the kernel is a shared attack surface: a kernel exploit from inside a container can compromise the host and every other container on it.",
          "So for untrusted or multi-tenant workloads I add a stronger boundary: gVisor, which intercepts syscalls in a user-space kernel, or microVM runtimes such as Kata Containers or Firecracker, which give each container or pod its own lightweight VM. In Kubernetes these are selected with a RuntimeClass."
        ],
        followups: [
          "What does the default seccomp profile block?",
          "Why can't you run a Windows container on a Linux kernel?",
          "When would you choose gVisor over Kata?"
        ]
      },
      {
        id: "docker-pid1-signals",
        cat: "Fundamentals and runtime",
        level: "M",
        q: "Why does docker stop take 10 seconds for some containers, and what does PID 1 have to do with it?",
        a: [
          "docker stop sends SIGTERM to PID 1 in the container, waits the grace period (10 seconds by default), then sends SIGKILL. If the app exits promptly on SIGTERM you never notice. If it takes the full 10 seconds, PID 1 is ignoring SIGTERM.",
          "Two usual causes. First, the shell form of CMD or ENTRYPOINT, like CMD npm start, runs the app under /bin/sh -c, so the shell is PID 1 and does not forward signals to the app. Use the exec form, CMD [\"node\", \"server.js\"], or exec in a wrapper script. Second, PID 1 is special in Linux: the kernel does not apply default signal handlers to it, so a process that does not explicitly handle SIGTERM ignores it. Many runtimes install handlers, but plenty of apps do not.",
          "PID 1 also has to reap zombie children. If the app spawns subprocesses and does not wait on them, zombies accumulate. The fix for both is a tiny init: docker run --init injects tini as PID 1, or I add tini or dumb-init to the image as the entrypoint. And the app itself should handle SIGTERM by stopping intake, finishing in-flight requests and exiting, which matters even more behind Kubernetes."
        ],
        code: {
          lang: "dockerfile",
          src: [
            "# bad: sh -c is PID 1 and swallows SIGTERM",
            "CMD npm start",
            "",
            "# good: exec form, app is PID 1 (and handles SIGTERM)",
            "CMD [\"node\", \"server.js\"]",
            "",
            "# or a minimal init that forwards signals and reaps zombies",
            "ENTRYPOINT [\"/usr/bin/tini\", \"--\"]",
            "CMD [\"node\", \"server.js\"]"
          ]
        },
        followups: [
          "How do you change the stop signal or the grace period?",
          "Why does npm start often not forward signals?",
          "How does this interact with Kubernetes terminationGracePeriodSeconds and preStop hooks?"
        ]
      },
      {
        id: "docker-exit-codes",
        cat: "Debugging and operations",
        level: "E",
        q: "A container exited with code 137. Another exited with 139. What do these mean?",
        a: [
          "Exit codes above 128 mean the process was killed by a signal, and the signal number is the code minus 128. 137 is 128 plus 9, SIGKILL. 139 is 128 plus 11, SIGSEGV, a segmentation fault. 143 is 128 plus 15, SIGTERM, which is a normal stop that the app did not handle with a clean exit 0.",
          "For 137 the most common cause is the out-of-memory killer acting on the container's memory limit, so I check docker inspect for State.OOMKilled, docker stats history, and dmesg for oom-kill lines. But 137 also happens when docker stop or Kubernetes escalates to SIGKILL after the grace period, so OOMKilled false plus a recent stop means 'did not shut down in time', not memory.",
          "For 139 the app crashed on an invalid memory access: a native library bug, an ABI mismatch such as binaries built against glibc running on Alpine's musl, or a wrong CPU architecture binary under emulation. Other codes worth knowing: 1 is a generic application error, 126 means the command is not executable, and 127 means command not found, often a bad entrypoint path or a missing interpreter in a slim image."
        ],
        code: {
          lang: "bash",
          src: [
            "docker inspect web --format '{{.State.ExitCode}} oom={{.State.OOMKilled}} {{.State.Error}}'",
            "docker logs --tail 50 web",
            "journalctl -k | grep -i oom",
            "docker events --filter container=web --since 30m"
          ]
        },
        followups: [
          "How would you tell a Kubernetes OOMKilled from a node-level eviction?",
          "Why do Alpine images sometimes cause segfaults with prebuilt binaries?",
          "What exit code does a container get if PID 1 exits normally but a child crashed?"
        ]
      },
      {
        id: "docker-crashing-container",
        cat: "Debugging and operations",
        level: "M",
        q: "Scenario: a container starts and immediately exits, over and over. How do you debug it?",
        a: [
          "First docker ps -a for the exit code and docker logs for the output of the last attempt; most of the time the app printed the reason, a missing environment variable or config file, a failed database connection, a permission error on a mounted volume. docker inspect gives the exit code, OOMKilled flag, the effective entrypoint and cmd, env and mounts, which catches mistakes like a typo in the command or a volume mounted over the app directory.",
          "If the logs are empty, I override the entrypoint and get a shell in the same image with the same env and mounts: docker run -it --rm --entrypoint sh plus the same flags, then run the real command by hand and watch it fail. For distroless images with no shell, I use docker debug if available in my Docker edition, or attach a debug container that shares the target's namespaces, or copy the filesystem out with docker export or docker cp to inspect it.",
          "Common root causes in order of frequency: the command exits because it daemonizes or is not a long-running process, missing config or secrets, wrong architecture image (exec format error), permissions when running as non-root against a root-owned volume, the app crashing on startup because a dependency is not ready (compose depends_on with a healthcheck condition fixes that), and OOM during startup."
        ],
        steps: [
          "docker ps -a and docker logs for the exit code and last output.",
          "docker inspect for entrypoint, cmd, env, mounts and OOMKilled.",
          "Re-run with --entrypoint sh and the same flags; run the command by hand.",
          "For images without a shell, use a debug container or export the filesystem.",
          "Check architecture, file permissions as the container user, and dependency readiness."
        ],
        code: {
          lang: "bash",
          src: [
            "docker ps -a --filter name=api",
            "docker logs api",
            "docker inspect api --format '{{json .Config.Entrypoint}} {{json .Config.Cmd}} {{.State.ExitCode}}'",
            "docker run -it --rm --entrypoint sh --env-file .env -v $PWD/config:/app/config myorg/api:1.4.2",
            "docker image inspect myorg/api:1.4.2 --format '{{.Os}}/{{.Architecture}}'"
          ]
        },
        followups: [
          "What does 'exec format error' tell you?",
          "How do you debug a distroless container in Kubernetes?",
          "How do restart policies interact with crash loops?"
        ]
      },
      {
        id: "docker-debug-networking",
        cat: "Debugging and operations",
        level: "M",
        q: "Scenario: the app container cannot reach the database container. How do you troubleshoot?",
        a: [
          "First, are they on the same user-defined network? The default bridge network has no service DNS, so a hostname like db only resolves on user-defined networks, including the one Compose creates. docker network inspect shows which containers are attached. If they are on different networks, I connect them or fix the compose file.",
          "Then I test from inside the app container's network namespace. If the image has no tools, I run a throwaway tools container that shares its namespace, for example docker run --rm -it --network container:app nicolaka/netshoot, and try dig db, nc -vz db 5432. DNS failing points at networks; DNS working but connection refused points at the database listening only on 127.0.0.1 inside its container, or on a different port, or not being ready yet.",
          "Classic mistakes: using localhost to reach another container (localhost is the app container itself), using the host-published port instead of the container port between containers, the database still initializing when the app starts, and host firewall rules interfering with Docker's own iptables or nftables rules."
        ],
        code: {
          lang: "bash",
          src: [
            "docker network ls; docker network inspect app_default --format '{{range .Containers}}{{.Name}} {{end}}'",
            "docker run --rm -it --network container:app nicolaka/netshoot",
            "# inside: dig db ; nc -vz db 5432 ; curl -v http://api:8080/healthz",
            "docker exec db ss -ltn     # is postgres listening on 0.0.0.0:5432?"
          ]
        },
        followups: [
          "Why doesn't DNS work on the default bridge network?",
          "How does Docker's embedded DNS server work?",
          "What is the difference between EXPOSE and -p?"
        ]
      },
      // ---------- Images and builds ----------
      {
        id: "docker-layer-caching",
        cat: "Images and builds",
        level: "E",
        q: "How does Docker layer caching work, and how do you order a Dockerfile to make builds fast?",
        a: [
          "Each instruction that changes the filesystem produces a layer. When building, Docker reuses a cached layer if the instruction and its inputs are unchanged: for RUN it compares the command string, for COPY and ADD it checksums the copied files. Once one step misses the cache, every step after it rebuilds.",
          "So I order from least to most frequently changing: base image, system packages, then copy only the dependency manifests (package.json and the lockfile, requirements.txt, go.mod and go.sum), install dependencies, and only then copy the application source. A code change then reuses the expensive dependency layer.",
          "Supporting habits: a .dockerignore that excludes .git, node_modules, build output and secrets, so they do not bust the cache or leak into the image; combining apt-get update and install in one RUN with cleanup; and BuildKit cache mounts so package manager caches persist across builds without ending up in the image."
        ],
        code: {
          lang: "dockerfile",
          src: [
            "FROM node:22-slim",
            "WORKDIR /app",
            "COPY package.json package-lock.json ./",
            "RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev",
            "COPY . .",
            "USER node",
            "CMD [\"node\", \"server.js\"]"
          ]
        },
        followups: [
          "Why does COPY . . early in the file kill caching?",
          "How do you share build cache between CI runners?",
          "Why can RUN apt-get update in its own layer cause stale packages?"
        ]
      },
      {
        id: "docker-multi-stage",
        cat: "Images and builds",
        level: "E",
        q: "What is a multi-stage build and why use one?",
        a: [
          "A multi-stage Dockerfile has several FROM statements. Early stages have the full toolchain: compilers, dev dependencies, test tools. The final stage starts from a small runtime base and copies only the built artifact with COPY --from=build. The compiler, source code and caches never reach the shipped image.",
          "Benefits: much smaller images (a Go service can go from about a gigabyte on the golang image to a few megabytes on distroless or scratch), a much smaller attack surface and fewer CVEs in scans, and one Dockerfile that describes both build and runtime. With BuildKit, stages that the target does not depend on are skipped and independent stages build in parallel, and --target lets me build a test stage in CI.",
          "Watch-outs: copy the right runtime dependencies (CA certificates, timezone data, shared libraries if not statically linked), and match libc between build and runtime stages, glibc versus musl, or the binary fails to start."
        ],
        code: {
          lang: "dockerfile",
          src: [
            "FROM golang:1.23 AS build",
            "WORKDIR /src",
            "COPY go.mod go.sum ./",
            "RUN go mod download",
            "COPY . .",
            "RUN CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o /out/linkly ./cmd/linkly",
            "",
            "FROM gcr.io/distroless/static-debian12:nonroot",
            "COPY --from=build /out/linkly /linkly",
            "USER nonroot",
            "ENTRYPOINT [\"/linkly\"]"
          ]
        },
        followups: [
          "How would you run unit tests as part of this build?",
          "What does CGO_ENABLED=0 change?",
          "Why is scratch harder to operate than distroless?"
        ]
      },
      {
        id: "docker-image-size",
        cat: "Images and builds",
        level: "M",
        q: "Scenario: your Python image is 1.8 GB. How do you shrink it, and why does size matter?",
        a: [
          "Size matters for pull time (cold starts, autoscaling, node replacement), registry storage and egress cost, and mostly for security: every extra package is something that can have a CVE. I start by measuring with docker history and a tool like dive to see which layers are big.",
          "Typical wins: switch from the full python image to python slim or a distroless Python base, use a multi-stage build where a builder stage compiles wheels and the final stage only installs them, install with --no-cache-dir or a BuildKit cache mount so pip caches are not in a layer, avoid installing build-essential in the final image, and keep a strict .dockerignore so the context does not include virtualenvs, data files or .git.",
          "A subtle one: deleting files in a later layer does not shrink the image, because the earlier layer still contains them. Cleanup has to happen in the same RUN that created the files. Alpine can be smaller but musl breaks many prebuilt Python wheels, which then compile from source, so for Python I usually prefer Debian slim."
        ],
        code: {
          lang: "bash",
          src: [
            "docker history --no-trunc --format '{{.Size}}\t{{.CreatedBy}}' myorg/app:latest | sort -h | tail",
            "dive myorg/app:latest",
            "docker image ls myorg/app"
          ]
        },
        followups: [
          "Why does RUN rm in a separate layer not reduce size?",
          "Alpine or Debian slim for a Python service, and why?",
          "How would you enforce a size budget in CI?"
        ]
      },
      {
        id: "docker-buildkit",
        cat: "Images and builds",
        level: "M",
        q: "What does BuildKit add over the legacy builder, and how do you use it in CI?",
        a: [
          "BuildKit has been the default builder in Docker Engine since version 23. It builds a dependency graph from the Dockerfile, so it skips unused stages and runs independent stages in parallel. It adds RUN mount types: cache mounts for package manager caches, secret mounts that expose a secret to one RUN without writing it to any layer, and SSH mounts for private Git dependencies. It also exports and imports cache to registries or CI caches.",
          "With buildx I can build multi-platform images (linux/amd64 and linux/arm64) in one command, using QEMU emulation or native builder nodes for each architecture, and push a manifest list. buildx also produces provenance attestations and SBOMs attached to the image.",
          "In CI the important part is remote cache, because CI runners are usually ephemeral: --cache-to and --cache-from with type=registry or the GitHub Actions cache backend means a code-only change reuses dependency layers from previous runs. Secrets such as a private package token go in via --secret, never ARG, because build args are visible in image history."
        ],
        code: {
          lang: "bash",
          src: [
            "docker buildx build \\",
            "  --platform linux/amd64,linux/arm64 \\",
            "  --cache-from type=registry,ref=ghcr.io/acme/linkly:buildcache \\",
            "  --cache-to type=registry,ref=ghcr.io/acme/linkly:buildcache,mode=max \\",
            "  --secret id=npmrc,src=$HOME/.npmrc \\",
            "  --provenance=true --sbom=true \\",
            "  -t ghcr.io/acme/linkly:1.4.2 --push ."
          ]
        },
        followups: [
          "Why should secrets never be passed as build args?",
          "How does emulated multi-arch building affect build time?",
          "What does mode=max change in the cache export?"
        ]
      },
      {
        id: "docker-tags-digests",
        cat: "Images and builds",
        level: "M",
        q: "Why is deploying the latest tag a bad idea, and how should you tag and reference images?",
        a: [
          "Tags are mutable pointers. latest just means 'whatever was pushed last without a tag', so two nodes pulling the same tag at different times can run different code, rollbacks are ambiguous, and you cannot tell from a manifest what is actually running. With pull policies that skip pulling when the tag exists locally, you can even get stale images.",
          "I tag every build immutably, typically with the Git commit SHA plus a semantic version for releases, and configure the registry to make tags immutable where supported (ECR has tag immutability, for example). For deployments I reference the image by digest, image@sha256:..., which is content-addressed and cannot change. Tools like Kustomize, Helm values or Argo CD Image Updater can write digests for you.",
          "Same for base images: pin FROM to a specific version, ideally with a digest, and let Renovate or Dependabot open PRs when a new base is published, so updates are deliberate and tested rather than surprise changes on rebuild."
        ],
        code: {
          lang: "bash",
          src: [
            "docker build -t ghcr.io/acme/linkly:$(git rev-parse --short HEAD) .",
            "docker buildx imagetools inspect ghcr.io/acme/linkly:1.4.2   # shows the digest",
            "# deploy by digest",
            "# image: ghcr.io/acme/linkly@sha256:3f1c...e9a"
          ]
        },
        followups: [
          "How do you promote the same image from staging to production?",
          "What is a manifest list or image index?",
          "How do you keep pinned base images up to date?"
        ]
      },
      {
        id: "docker-registries",
        cat: "Images and builds",
        level: "M",
        q: "How would you run container registries for a company, and what about Docker Hub rate limits?",
        a: [
          "I use a managed registry close to where workloads run: ECR, Artifact Registry, Azure Container Registry, or GHCR or GitLab's registry for code-adjacent images; Harbor or Artifactory when self-hosting or multi-cloud. Requirements I check: IAM integration so nodes pull without static passwords, vulnerability scanning, immutable tags, lifecycle policies to delete old untagged images (registries quietly become a large bill), replication across regions, and support for OCI artifacts such as signatures and SBOMs.",
          "Docker Hub applies pull rate limits to anonymous and free accounts, and many outages happened when CI or clusters behind one NAT IP hit them. The fix is a pull-through cache: ECR and Artifact Registry both offer remote or pull-through repositories, and Harbor can proxy Docker Hub. Authenticating pulls with a paid account helps too. That also protects you if an upstream image disappears.",
          "For supply chain hygiene I mirror or rebuild the third-party images we depend on into our registry, scan them, and allow clusters to pull only from approved registries via an admission policy."
        ],
        followups: [
          "How do Kubernetes nodes authenticate to ECR without secrets?",
          "What would a lifecycle policy for a busy repository look like?",
          "How do you restrict which registries a cluster can pull from?"
        ]
      },
      // ---------- Networking and storage ----------
      {
        id: "docker-network-modes",
        cat: "Networking and storage",
        level: "E",
        q: "Explain Docker's network drivers: bridge, host, none, overlay and macvlan.",
        a: [
          "bridge is the default: each container gets a veth pair into a Linux bridge (docker0 for the default network) with a private IP, outbound traffic is masqueraded, and inbound traffic reaches it only through published ports, -p 8080:80, which Docker implements with iptables or nftables DNAT rules. User-defined bridge networks add an embedded DNS server so containers find each other by name, and better isolation between groups of containers.",
          "host removes network isolation: the container uses the host's network stack directly, so no port mapping and no NAT overhead, which can help for high packet rates, but port conflicts become your problem and isolation is weaker. none gives only a loopback interface, for batch jobs that need no network.",
          "overlay spans multiple hosts using VXLAN, used by Swarm; macvlan and ipvlan give containers addresses directly on the physical network, for legacy apps that expect to be on the LAN. In Kubernetes none of these apply directly; the CNI plugin owns pod networking."
        ],
        code: {
          lang: "bash",
          src: [
            "docker network create appnet",
            "docker run -d --name db --network appnet postgres:17",
            "docker run -d --name api --network appnet -p 8080:8080 myorg/api:1.4.2",
            "docker run --rm --network host nginx:1.27   # binds directly on host :80"
          ]
        },
        followups: [
          "Why can publishing a port bypass a host firewall like ufw?",
          "What is the difference between -p 8080:80 and -p 127.0.0.1:8080:80?",
          "How does the embedded DNS server resolve names?"
        ]
      },
      {
        id: "docker-volumes",
        cat: "Networking and storage",
        level: "E",
        q: "Volumes, bind mounts and tmpfs: when do you use each?",
        a: [
          "Named volumes are managed by Docker under its data directory, independent of any container's lifecycle, and are the right place for persistent data such as a database's files in development or on a single host. Docker initializes an empty named volume with the image's content at that path, which is convenient. Volume drivers can back them with NFS or cloud storage.",
          "Bind mounts map a specific host path into the container. They are ideal in development for live code reloading and for injecting config files, but they couple the container to the host's directory layout and permissions: the container's UID must be able to read or write the host files, a frequent source of 'permission denied' when running as non-root.",
          "tmpfs mounts live in memory and vanish when the container stops, good for scratch space and sensitive temporary files, and they combine nicely with a read-only root filesystem. Everything not in a mount goes to the container's writable layer, which is slower on overlay2 and is lost on removal, so I treat that layer as disposable."
        ],
        code: {
          lang: "bash",
          src: [
            "docker volume create pgdata",
            "docker run -d -v pgdata:/var/lib/postgresql/data postgres:17",
            "docker run --rm -v $PWD/src:/app/src:ro myorg/api:dev",
            "docker run --read-only --tmpfs /tmp:size=64m myorg/api:1.4.2",
            "docker run --rm -v pgdata:/data -v $PWD:/backup alpine tar czf /backup/pg.tgz -C /data ."
          ]
        },
        followups: [
          "How do you back up a named volume?",
          "How do you fix UID mismatches on bind mounts?",
          "Why should a database container not write to its writable layer?"
        ]
      },
      {
        id: "docker-logging",
        cat: "Networking and storage",
        level: "M",
        q: "How does container logging work, and how have you seen it go wrong?",
        a: [
          "Containers should log to stdout and stderr. The Docker daemon captures those streams through a logging driver; the default json-file driver writes them to a JSON file per container on the host, which is what docker logs reads. The local driver is more compact, and drivers such as fluentd, syslog, journald or the cloud providers' drivers send logs elsewhere directly.",
          "The classic failure: json-file has no rotation by default, so a chatty container fills the host disk over weeks. I set max-size and max-file in daemon.json (or per container), or use the local driver which rotates by default. The other failure is apps writing to log files inside the container, which bloats the writable layer and is invisible to docker logs and to log collectors.",
          "In production I ship logs with an agent such as Fluent Bit, Vector or the OpenTelemetry Collector that tails container logs on the node and sends them to central storage, and I prefer structured JSON logs so they are queryable. Some remote drivers block the container if the destination is down unless you set non-blocking mode, which is another subtle outage cause."
        ],
        code: {
          lang: "json",
          src: [
            "{",
            "  \"log-driver\": \"local\",",
            "  \"log-opts\": { \"max-size\": \"20m\", \"max-file\": \"5\" }",
            "}"
          ]
        },
        followups: [
          "What does mode=non-blocking do and what is the trade-off?",
          "How do logs reach your central system on Kubernetes?",
          "Why should apps not write log files inside containers?"
        ]
      },
      {
        id: "docker-disk-full",
        cat: "Debugging and operations",
        level: "M",
        q: "Scenario: a CI runner or Docker host keeps running out of disk. Where does the space go and how do you manage it?",
        a: [
          "docker system df shows the breakdown: images, containers (writable layers), local volumes and build cache. On CI hosts it is usually build cache and dangling images from every build; on app hosts it is often unrotated json-file logs or volumes left behind by removed containers.",
          "Cleanup: docker system prune removes stopped containers, unused networks, dangling images and build cache; -a also removes images not used by any container; --volumes includes unused volumes, which deletes data, so I never run that blindly on a host with databases. docker builder prune with --filter until=72h or a keep-storage limit trims build cache gradually instead of wiping it.",
          "Then I make it systematic: log rotation in daemon.json, a scheduled prune with age filters on CI runners, BuildKit garbage collection limits in the builder config, and Docker's data root on its own volume so a full Docker disk does not take down the OS. Better still, ephemeral CI runners that are thrown away after each job avoid accumulation entirely."
        ],
        code: {
          lang: "bash",
          src: [
            "docker system df -v",
            "docker builder prune -f --filter until=72h",
            "docker image prune -a -f --filter until=168h",
            "sudo du -sh /var/lib/docker/containers/*/*-json.log | sort -h | tail"
          ]
        },
        followups: [
          "What is a dangling image?",
          "Why is prune --volumes dangerous?",
          "How would you move Docker's data root to another disk?"
        ]
      },
      // ---------- Security ----------
      {
        id: "docker-security-hardening",
        cat: "Security",
        level: "M",
        q: "How do you harden a container image and its runtime configuration?",
        a: [
          "Image side: a minimal, pinned base (distroless, slim or a hardened base image), multi-stage builds so no compilers ship, a non-root USER with a numeric UID, no secrets baked in or passed as build args, and vulnerability scanning in CI with Trivy, Grype or Docker Scout, failing on fixable critical issues. I generate an SBOM and sign the image with cosign so the deploy side can verify it.",
          "Runtime side: run as non-root, --read-only root filesystem with tmpfs for scratch, --cap-drop ALL and add back only what is needed, --security-opt no-new-privileges, keep the default seccomp profile (never unconfined), set memory, CPU and PID limits, and avoid --privileged and host namespaces. Never mount the Docker socket into a container, because access to it is equivalent to root on the host.",
          "In Kubernetes the same ideas map to securityContext fields and Pod Security Admission at the restricted level, plus admission policies that require signed images from approved registries."
        ],
        code: {
          lang: "bash",
          src: [
            "docker run -d --name api \\",
            "  --user 10001:10001 --read-only --tmpfs /tmp \\",
            "  --cap-drop ALL --security-opt no-new-privileges \\",
            "  --memory 512m --cpus 1 --pids-limit 200 \\",
            "  ghcr.io/acme/linkly@sha256:3f1c...e9a",
            "trivy image --severity CRITICAL,HIGH --ignore-unfixed ghcr.io/acme/linkly:1.4.2"
          ]
        },
        followups: [
          "Why is mounting /var/run/docker.sock so dangerous?",
          "What does no-new-privileges prevent?",
          "How do you handle a critical CVE in a base image with no fix available?"
        ]
      },
      {
        id: "docker-rootless",
        cat: "Security",
        level: "H",
        q: "What is the difference between running containers as a non-root user, user namespace remapping and rootless Docker?",
        a: [
          "These are three different layers. USER in the Dockerfile only changes the UID of the process inside the container; the daemon still runs as root, and UID 0 inside the container is UID 0 on the host if the process ever gets root. It is the minimum baseline.",
          "User namespace remapping (userns-remap in daemon.json) maps container UID 0 to an unprivileged range of host UIDs, so a process that is root inside the container is a nobody on the host. It is a daemon-wide setting and complicates volume permissions and some features.",
          "Rootless mode runs the daemon itself and all containers as an unprivileged user, using user namespaces, so even a daemon compromise does not give host root. Limitations include networking performance and features that need privileges, such as binding low ports without tweaks and some storage options, though these have improved a lot. Podman was designed rootless and daemonless from the start, which is why many teams use it for CI and developer machines. For build pipelines, rootless BuildKit or tools such as Buildah avoid privileged Docker-in-Docker."
        ],
        followups: [
          "Why is Docker-in-Docker with --privileged a security problem in CI?",
          "What do subuid and subgid files do?",
          "How does Podman's model differ from Docker's daemon?"
        ]
      },
      {
        id: "docker-secrets",
        cat: "Security",
        level: "M",
        q: "How should secrets get into containers at build time and at run time?",
        a: [
          "At build time: never COPY a secret into the image and never pass it with ARG or ENV, because layers and image history are readable by anyone who can pull the image, and deleting the file in a later layer does not remove it. BuildKit secret mounts expose the secret as a file only for the duration of one RUN step, and SSH mounts forward an agent for private repository access.",
          "At run time: environment variables are common and acceptable for many cases, but they leak through docker inspect, crash dumps and child processes. Files mounted from a secret store are better: Docker Compose and Swarm secrets mount files under /run/secrets, Kubernetes mounts Secrets as files, and external stores such as Vault, AWS Secrets Manager or the External Secrets Operator sync values in with rotation.",
          "The best secret is one that does not exist: workload identity (IAM roles for service accounts, GKE Workload Identity, Azure workload identity) gives short-lived cloud credentials without any stored key."
        ],
        code: {
          lang: "dockerfile",
          src: [
            "# syntax=docker/dockerfile:1",
            "FROM python:3.12-slim",
            "RUN --mount=type=secret,id=pip_conf,target=/etc/pip.conf \\",
            "    pip install --no-cache-dir -r requirements.txt",
            "# build: docker build --secret id=pip_conf,src=./pip.conf ."
          ]
        },
        followups: [
          "How would you find secrets already baked into old images?",
          "Why are env vars considered weaker than mounted files?",
          "How do you rotate a secret without restarting containers?"
        ]
      },
      {
        id: "docker-supply-chain",
        cat: "Security",
        level: "H",
        q: "How do you know that the image running in production is the one your pipeline built from reviewed code?",
        a: [
          "Several links in a chain. Builds happen only in CI from protected branches, never on laptops. The pipeline produces an image identified by digest, an SBOM listing its contents, and a provenance attestation recording the source commit, builder and parameters, which is what SLSA levels are about. buildx can generate both, and GitHub has built-in artifact attestations.",
          "Then I sign: cosign with keyless signing via Sigstore uses the CI job's OIDC identity, so the signature says 'built by this workflow in this repo', with no private key to protect. The signature and attestations are stored in the registry next to the image.",
          "Finally I verify at deploy time: an admission controller such as Kyverno, the Sigstore policy-controller or a cloud equivalent (for example Binary Authorization on GKE) rejects pods whose images are not signed by the expected identity or not referenced by digest. That closes the loop: an attacker who pushes an image to the registry still cannot get it to run."
        ],
        code: {
          lang: "bash",
          src: [
            "cosign sign --yes ghcr.io/acme/linkly@sha256:3f1c...e9a",
            "cosign verify ghcr.io/acme/linkly@sha256:3f1c...e9a \\",
            "  --certificate-identity-regexp 'https://github.com/acme/linkly/.github/workflows/release.yml@.*' \\",
            "  --certificate-oidc-issuer https://token.actions.githubusercontent.com"
          ]
        },
        followups: [
          "What is the difference between an SBOM and a provenance attestation?",
          "What does keyless signing actually sign with?",
          "How would you roll out signature enforcement without breaking existing workloads?"
        ]
      },
      // ---------- Compose and health ----------
      {
        id: "docker-healthchecks",
        cat: "Debugging and operations",
        level: "E",
        q: "What does a HEALTHCHECK do in Docker, and how do you write a good one?",
        a: [
          "HEALTHCHECK tells Docker how to test whether the container is working, with an interval, timeout, retries and a start period. The status shows as starting, healthy or unhealthy in docker ps. Plain Docker does not restart unhealthy containers by itself; the value is that Compose can gate startup order on it (depends_on with condition service_healthy) and Swarm replaces unhealthy tasks. Kubernetes ignores the Dockerfile HEALTHCHECK and uses its own probes instead.",
          "A good check tests the process cheaply and honestly: hit a lightweight health endpoint over localhost, do not call downstream dependencies (otherwise a database blip marks every app container unhealthy and causes a cascade), keep the timeout short, and use a start period long enough for slow boots.",
          "A practical gotcha: the check runs inside the container, so curl or wget must exist in the image. In distroless images I build a tiny health subcommand into the app binary instead."
        ],
        code: {
          lang: "dockerfile",
          src: [
            "HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \\",
            "  CMD [\"/linkly\", \"healthcheck\"]"
          ]
        },
        followups: [
          "Why should a health check not depend on the database?",
          "How do Kubernetes liveness and readiness probes differ from this?",
          "How does Compose use health status?"
        ]
      },
      {
        id: "docker-compose",
        cat: "Debugging and operations",
        level: "E",
        q: "What is Docker Compose good for, and would you use it in production?",
        a: [
          "Compose describes a multi-container application in one YAML file: services, networks, volumes, environment, healthchecks and dependencies. docker compose up gives every developer the same local stack, the app plus Postgres, Redis and a mock of some external API, in one command. Compose v2 is a Docker CLI plugin, invoked as docker compose with a space, and the old top-level version key is obsolete.",
          "Useful features: profiles to make optional services opt-in, override files for local tweaks, depends_on with health conditions for startup order, compose watch for syncing code changes into running containers, and env files for configuration. It is also great in CI for integration tests: start the dependencies, run the tests, tear down.",
          "In production I would use it only for small single-host deployments, such as an internal tool on one VM, accepting that there is no multi-host scheduling, rolling updates or self-healing beyond restart policies. For anything that needs high availability I move to Kubernetes, ECS or a similar orchestrator, and I keep the Compose file for local development."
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
            "    image: postgres:17",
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
        },
        followups: [
          "How do you run integration tests in CI with Compose?",
          "What is the difference between depends_on with and without a condition?",
          "How would you migrate a Compose app to Kubernetes?"
        ]
      },
      {
        id: "docker-resource-limits",
        cat: "Fundamentals and runtime",
        level: "M",
        q: "What happens when a container exceeds its memory limit versus its CPU limit?",
        a: [
          "Memory is incompressible. When a container's cgroup hits its memory limit, the kernel first tries to reclaim page cache within the cgroup, and if it cannot free enough, the OOM killer kills a process inside that cgroup, typically the main one, so the container exits with 137 and OOMKilled true. Without a limit, a leaking container can push the whole host into a system-wide OOM where any process might die.",
          "CPU is compressible. A CPU limit (--cpus, cgroup cpu.max) is enforced by the CFS bandwidth controller per period, 100 ms by default; once the container uses its quota in that window it is throttled until the next period. Nothing is killed, but latency suffers: a multi-threaded app can burn a 1-CPU quota in 25 ms across four threads and then sit idle for 75 ms, giving tail-latency spikes even at low average utilization.",
          "So I always set memory limits, sized from observed peak plus headroom, and I am more careful with CPU limits: CPU shares or Kubernetes requests guarantee a fair share without throttling. Runtimes also need to see the limits: modern JVMs, Go via GOMAXPROCS settings and Node read cgroup limits, but older versions sized themselves to the host."
        ],
        code: {
          lang: "bash",
          src: [
            "docker run -d --memory 512m --memory-swap 512m --cpus 1.5 --pids-limit 300 myorg/api:1.4.2",
            "docker stats --no-stream",
            "docker exec api cat /sys/fs/cgroup/cpu.stat    # nr_throttled, throttled_usec"
          ]
        },
        followups: [
          "Why is CPU throttling visible in p99 latency but not in average CPU?",
          "What does --memory-swap equal to --memory mean?",
          "How do JVMs pick heap size inside a container?"
        ]
      },
      {
        id: "docker-entrypoint-vs-cmd",
        cat: "Images and builds",
        level: "E",
        q: "What is the difference between ENTRYPOINT and CMD, and between COPY and ADD?",
        a: [
          "ENTRYPOINT defines the executable that always runs; CMD supplies default arguments, or the whole command if there is no ENTRYPOINT. Arguments after the image name in docker run replace CMD but not ENTRYPOINT, and --entrypoint overrides the entrypoint. A common pattern is ENTRYPOINT as the binary or a small init wrapper and CMD as default flags users can change.",
          "Both should use the exec form, a JSON array, so the process gets signals directly and no shell is involved. If an entrypoint script needs shell logic, it should end with exec \"$@\" so the final process replaces the shell and becomes PID 1.",
          "COPY copies files from the build context. ADD also fetches remote URLs and auto-extracts local tar archives, which is surprising behaviour and a supply chain risk when it downloads unverified content, so I use COPY by default and ADD only when I specifically want tar extraction or a remote file with a checksum."
        ],
        code: {
          lang: "dockerfile",
          src: [
            "COPY docker-entrypoint.sh /usr/local/bin/",
            "ENTRYPOINT [\"docker-entrypoint.sh\"]",
            "CMD [\"gunicorn\", \"-b\", \"0.0.0.0:8000\", \"app:app\"]",
            "# docker-entrypoint.sh ends with:  exec \"$@\""
          ]
        },
        followups: [
          "What happens if you combine a shell-form ENTRYPOINT with CMD?",
          "Why does exec \"$@\" matter in entrypoint scripts?"
        ]
      }
    ]
  },
  // =====================================================================
  // JENKINS
  // =====================================================================
  {
    id: "jenkins",
    title: "Jenkins",
    blurb: "Controller and agent architecture, pipelines as code, shared libraries, credentials, Configuration as Code, scaling and the operational problems of running Jenkins for real.",
    items: [
      // ---------- Architecture ----------
      {
        id: "jenkins-architecture",
        cat: "Architecture and scaling",
        level: "E",
        q: "Describe Jenkins' architecture. What runs on the controller and what runs on agents?",
        a: [
          "Jenkins has a controller and agents. The controller is a Java web application that serves the UI and API, stores configuration, job definitions and build history in JENKINS_HOME on disk, schedules builds into a queue, and orchestrates pipelines. Agents are separate machines, VMs or containers that connect to the controller (over inbound TCP or WebSocket, or by the controller launching them over SSH) and run the actual build steps on their executors.",
          "Best practice is zero executors on the controller. Builds running there have access to JENKINS_HOME and all credentials, which is a security problem, and they compete with the controller for CPU and memory, which makes the UI and scheduling slow. Everything runs on agents, ideally ephemeral ones created per build.",
          "Worth noting for pipelines: the Pipeline script itself, the Groovy, executes on the controller in the CPS engine, and only steps inside a node or agent block such as sh run on the agent. That is why heavy Groovy logic in a Jenkinsfile slows the controller down, and why pipelines should orchestrate and delegate real work to shell scripts and tools."
        ],
        followups: [
          "Why should the controller have zero executors?",
          "What is the difference between inbound and SSH agents?",
          "What lives in JENKINS_HOME?"
        ]
      },
      {
        id: "jenkins-k8s-agents",
        cat: "Architecture and scaling",
        level: "M",
        q: "How do Kubernetes agents work in Jenkins, and what are the pitfalls?",
        a: [
          "With the Kubernetes plugin, Jenkins creates a pod per build from a pod template. The pod has a jnlp container running the agent process that connects back to the controller, plus any tool containers I define (maven, node, kaniko or buildkit, kubectl). In the pipeline, container('maven') switches which container steps run in. The workspace is a shared emptyDir, and the pod is deleted when the build finishes, so every build starts clean and capacity scales with the cluster.",
          "I define pod templates as YAML in the Jenkinsfile or in a shared library, set resource requests and limits on every container so the scheduler can pack them, use a dedicated namespace with a ResourceQuota, and give the agent pods a service account with only the permissions builds need.",
          "Pitfalls: slow pod start (image pulls; pre-pull or use small images and a registry mirror), no persistent caches between builds unless I add a cache volume or remote cache, Docker builds needing privileged Docker-in-Docker (I use Kaniko, BuildKit rootless or Buildah instead), the controller needing network reachability from agent pods (WebSocket mode helps across clusters), and pods stuck Pending because of quotas or node capacity, which shows up as builds 'waiting for next available executor'."
        ],
        code: {
          lang: "groovy",
          src: [
            "pipeline {",
            "  agent {",
            "    kubernetes {",
            "      yaml '''",
            "apiVersion: v1",
            "kind: Pod",
            "spec:",
            "  containers:",
            "  - name: maven",
            "    image: maven:3.9-eclipse-temurin-21",
            "    command: [sleep]",
            "    args: [infinity]",
            "    resources:",
            "      requests: {cpu: 1, memory: 2Gi}",
            "      limits: {memory: 2Gi}",
            "'''",
            "    }",
            "  }",
            "  stages {",
            "    stage('Build') {",
            "      steps { container('maven') { sh 'mvn -B -ntp verify' } }",
            "    }",
            "  }",
            "}"
          ]
        },
        followups: [
          "How do you cache Maven or npm dependencies with ephemeral pods?",
          "How would you build container images inside these pods without privileged mode?",
          "Why might builds sit in the queue even though the cluster has capacity?"
        ]
      },
      {
        id: "jenkins-scaling",
        cat: "Architecture and scaling",
        level: "H",
        q: "Your Jenkins controller serves 300 developers and is getting slow. How do you scale it?",
        a: [
          "First I find what is slow, because Jenkins scales vertically on one controller and has no active-active clustering in the open source version. I check the JVM: heap usage and GC pauses (GC logs, the Metrics plugin or JMX into Prometheus), thread dumps when the UI hangs, the build queue length, and disk I/O on JENKINS_HOME, which is often the real bottleneck because build logs and history are lots of small files.",
          "Common fixes on one controller: move all builds off the controller, give it a properly sized heap with G1 and fast SSD storage, discard old builds and artifacts with buildDiscarder, store artifacts in S3 or Artifactory instead of on the controller, reduce Groovy work in pipelines and set pipeline durability to performance-optimized where acceptable, audit and remove unneeded plugins, and cut down on polling by using webhooks.",
          "When one controller is not enough, I scale horizontally by splitting: several controllers by team or business unit, each managed identically with Configuration as Code and the same shared libraries, which also limits blast radius during upgrades. For agents, elastic capacity with Kubernetes or EC2 agents. At that point I would also raise whether a managed CI such as GitHub Actions or GitLab CI is a better long-term answer than operating a fleet of Jenkins controllers."
        ],
        steps: [
          "Measure: heap, GC, thread dumps, queue length, disk I/O on JENKINS_HOME.",
          "Zero executors on the controller; elastic ephemeral agents.",
          "Right-size JVM heap, use G1, fast disk.",
          "Build discarders and external artifact storage.",
          "Webhooks instead of SCM polling; fewer plugins; lighter Groovy.",
          "Split into multiple controllers managed with JCasC when one is not enough."
        ],
        followups: [
          "How do you take a thread dump of a hung Jenkins?",
          "What does pipeline durability trade away for speed?",
          "Is there a way to make Jenkins highly available?"
        ]
      },
      {
        id: "jenkins-backup-restore",
        cat: "Architecture and scaling",
        level: "M",
        q: "How do you back up and restore Jenkins, and what is your disaster recovery plan?",
        a: [
          "Everything stateful is in JENKINS_HOME: config.xml files, job definitions, credentials (encrypted with keys in the secrets directory), plugins, users and build history. The most important parts to back up are the configuration, jobs, and the secrets directory including master.key, because without it the encrypted credentials are unreadable on restore. Workspaces and caches can be skipped.",
          "Mechanically I either snapshot the volume (EBS snapshots or a CSI VolumeSnapshot on Kubernetes) on a schedule, or run a file-level backup with a plugin or a script that excludes workspaces, and test restores regularly on a separate instance. A backup that has never been restored is a hope, not a plan.",
          "My preferred DR approach reduces what needs backing up at all: the controller is defined by Configuration as Code, a pinned plugins list and a container image, all in Git, and jobs come from multibranch or organization folders scanning repositories. Then rebuilding a controller is 'deploy the image, apply JCasC, let it rescan', and only build history and credentials need real backups, with credentials ideally coming from an external secret store too."
        ],
        followups: [
          "What happens if you restore JENKINS_HOME without the secrets directory?",
          "How would you test your restore process?",
          "Which data would you accept losing in a disaster?"
        ]
      },
      // ---------- Pipelines ----------
      {
        id: "jenkins-declarative-vs-scripted",
        cat: "Pipelines",
        level: "E",
        q: "What is the difference between declarative and scripted pipelines, and which do you use?",
        a: [
          "Both are Jenkinsfiles run by the Pipeline plugin. Scripted pipeline is a Groovy program inside node blocks: completely flexible, but you are writing code, with all the ways code can be messy. Declarative pipeline is a structured syntax, pipeline, agent, stages, steps, post, options, environment, when, parallel, that is validated before running, easier to read, and supported by tooling such as the Blue Ocean style visualizations and the declarative linter.",
          "I default to declarative for every application pipeline because consistency and readability matter more than flexibility for most teams, and post blocks give clean handling of success, failure and always. When I need logic that does not fit, I use a small script block, or better, move the logic into a shared library step or a shell script, so the Jenkinsfile stays declarative.",
          "Scripted is still useful inside shared libraries and for genuinely dynamic pipelines, for example generating parallel branches from a list of services at runtime."
        ],
        code: {
          lang: "groovy",
          src: [
            "pipeline {",
            "  agent { label 'linux' }",
            "  options { timeout(time: 30, unit: 'MINUTES'); buildDiscarder(logRotator(numToKeepStr: '50')) }",
            "  stages {",
            "    stage('Test')  { steps { sh 'make test' } }",
            "    stage('Deploy') {",
            "      when { branch 'main' }",
            "      steps { sh './deploy.sh staging' }",
            "    }",
            "  }",
            "  post { failure { echo 'notify the team here' } always { junit 'reports/**/*.xml' } }",
            "}"
          ]
        },
        followups: [
          "How do you validate a Jenkinsfile before pushing it?",
          "What does the options block let you configure?",
          "Why is heavy Groovy in a Jenkinsfile a performance problem?"
        ]
      },
      {
        id: "jenkins-shared-libraries",
        cat: "Pipelines",
        level: "M",
        q: "What are shared libraries, how do you structure and version them, and what are the risks?",
        a: [
          "A shared library is a Git repo of reusable pipeline code loaded with @Library. The vars directory holds global steps, each file defining a call method, so vars/buildJavaService.groovy becomes a step called buildJavaService. src holds normal Groovy classes, and resources holds files such as pod templates or scripts loaded with libraryResource. Teams then write a five-line Jenkinsfile that calls a standard pipeline.",
          "Versioning: I tag releases and have Jenkinsfiles pin a version, @Library('ci-lib@v3') _, so a library change cannot break every pipeline at once. A default version can be configured globally for teams that want to track the latest. Changes go through PRs with tests: JenkinsPipelineUnit for unit tests and a sandbox Jenkins or test jobs for integration.",
          "Risks: global trusted libraries run outside the Groovy sandbox with full controller privileges, so write access to that repo is effectively admin on Jenkins and must be protected like production code. Too much logic in Groovy makes pipelines slow and hard to debug; I keep library steps thin wrappers around shell and tooling. And an unpinned library is a single point of failure for all builds."
        ],
        code: {
          lang: "groovy",
          src: [
            "// vars/buildJavaService.groovy in the library repo",
            "def call(Map cfg = [:]) {",
            "  pipeline {",
            "    agent { kubernetes { yaml libraryResource('pods/maven.yaml') } }",
            "    stages {",
            "      stage('Build') { steps { container('maven') { sh 'mvn -B -ntp verify' } } }",
            "      stage('Image') { steps { container('kaniko') { sh \"/kaniko/executor --destination=${cfg.image}:${env.GIT_COMMIT}\" } } }",
            "    }",
            "  }",
            "}",
            "",
            "// Jenkinsfile in an application repo",
            "@Library('ci-lib@v3') _",
            "buildJavaService(image: 'registry.example.com/payments')"
          ]
        },
        followups: [
          "What is the difference between a trusted and an untrusted library?",
          "How do you test shared library code?",
          "How would you roll out a breaking change to 200 pipelines?"
        ]
      },
      {
        id: "jenkins-multibranch",
        cat: "Pipelines",
        level: "E",
        q: "What are multibranch pipelines and organization folders, and why use them?",
        a: [
          "A multibranch pipeline points at one repository, discovers branches and pull requests that contain a Jenkinsfile, and creates a child job for each automatically. When a branch is deleted the job goes away after the orphan strategy says so. An organization folder goes one level higher: it scans a GitHub organization or Bitbucket project and creates a multibranch job for every repo with a Jenkinsfile.",
          "The win is zero manual job configuration: onboarding a repo means adding a Jenkinsfile, PR builds and status checks just appear, and the pipeline definition is versioned with the code. Combined with webhooks from the Git host, builds start immediately on push instead of polling.",
          "Settings I care about: discovery traits (build PRs merged with the target branch, which catches integration problems earlier), trust settings for forked PRs so untrusted contributors cannot change the Jenkinsfile that runs with our credentials, and orphaned item strategies so history does not grow forever."
        ],
        followups: [
          "Why are fork PRs dangerous for a CI system with credentials?",
          "Why prefer webhooks over periodic scanning?",
          "How do you build only when certain paths change?"
        ]
      },
      {
        id: "jenkins-parallel-stages",
        cat: "Pipelines",
        level: "M",
        q: "How do you speed up a slow pipeline with parallelism, and what are the gotchas?",
        a: [
          "Declarative pipelines support parallel blocks inside a stage, and the matrix directive for combinations such as OS by JDK version. Independent work like unit tests, linting, security scanning and building the image can run side by side, each on its own agent if needed. For large test suites I split tests into shards across parallel branches, using timing data from previous runs to balance them.",
          "failFast true aborts the other branches when one fails, which saves agent time. Each parallel branch with its own agent gets its own workspace, so artifacts must be passed with stash and unstash or an external store; branches sharing one agent share a workspace and can trample each other's files.",
          "Other gotchas: parallelism multiplies agent demand, so the queue can become the bottleneck; shared resources such as a test database or deploy environment need the lock step from Lockable Resources to avoid races; and stash is meant for small files, because it goes through the controller. Before parallelizing I also check the boring fixes: dependency caching, not rebuilding what has not changed, and faster agents."
        ],
        code: {
          lang: "groovy",
          src: [
            "stage('Checks') {",
            "  failFast true",
            "  parallel {",
            "    stage('Unit')  { agent { label 'linux' } steps { sh 'make test' } }",
            "    stage('Lint')  { agent { label 'linux' } steps { sh 'make lint' } }",
            "    stage('Trivy') { agent { label 'linux' } steps { sh 'trivy fs --exit-code 1 --severity CRITICAL .' } }",
            "  }",
            "}",
            "stage('Integration') {",
            "  steps { lock(resource: 'staging-db') { sh 'make integration' } }",
            "}"
          ]
        },
        followups: [
          "Why is stash a bad way to pass large artifacts?",
          "How would you shard a test suite across parallel branches?",
          "How does the matrix directive work?"
        ]
      },
      {
        id: "jenkins-deploy-pipeline",
        cat: "Pipelines",
        level: "M",
        q: "Design a Jenkins pipeline that builds once and deploys to staging and production with an approval.",
        a: [
          "Build once, promote the same artifact. The pipeline builds and tests, produces an immutable image tagged with the commit SHA, scans and pushes it, and records the digest. Staging deploys that exact digest, runs smoke and integration tests, and production deploys the same digest later; nothing is rebuilt per environment, and environment differences live in config, not in the image.",
          "For the approval, an input step gated to a group with submitter, wrapped in a timeout so the build does not hold resources forever. Critically, the input step must run outside any agent block, with agent none at that stage level, otherwise it occupies an executor or a pod while waiting for a human. Deploy stages use a lock or a milestone so that an older build cannot deploy over a newer one.",
          "Increasingly I keep Jenkins for CI and let a GitOps tool such as Argo CD or Flux do the deploy: Jenkins updates the image digest in the environment repo, and promotion to production is a reviewed pull request. That gives an audit trail and drift correction that a push-based Jenkins deploy does not."
        ],
        code: {
          lang: "groovy",
          src: [
            "stage('Approve prod') {",
            "  agent none",
            "  options { timeout(time: 2, unit: 'HOURS') }",
            "  steps { input message: 'Deploy to production?', submitter: 'release-managers' }",
            "}",
            "stage('Deploy prod') {",
            "  agent { label 'deploy' }",
            "  steps { milestone(2); lock('prod-deploy') { sh \"./deploy.sh prod ${env.IMAGE_DIGEST}\" } }",
            "}"
          ]
        },
        followups: [
          "Why must input not run inside an agent?",
          "What does the milestone step protect against?",
          "Push-based deploys from Jenkins versus GitOps: trade-offs?"
        ]
      },
      // ---------- Security and credentials ----------
      {
        id: "jenkins-credentials",
        cat: "Security and administration",
        level: "M",
        q: "How does Jenkins handle credentials, and how do you keep secrets from leaking in builds?",
        a: [
          "The Credentials plugin stores secrets (usernames and passwords, secret text, SSH keys, certificates, files) encrypted on disk in JENKINS_HOME, scoped globally or to a folder so teams only see their own. Pipelines use withCredentials or the credentials() helper in an environment block, which binds the secret to an environment variable or temporary file for that block only, and Jenkins masks the value in console output.",
          "Masking is best effort. A secret can leak if it is transformed (base64 encoded, split, echoed with set -x), written to an archived file, or interpolated by Groovy into the command string. That last one is the classic mistake: sh \"curl -u $USER:$PASS\" with double quotes lets Groovy substitute the secret into the command text, which can appear in logs and process listings; single quotes leave it to the shell. Jenkins warns about this.",
          "Better still is avoiding stored secrets: use the HashiCorp Vault or cloud secrets manager credential providers so secrets live in a real secret store, and for cloud access use OIDC or instance or pod identity so agents get short-lived credentials. Folder-scoped credentials plus role-based authorization keep one team's pipelines from using another team's prod keys."
        ],
        code: {
          lang: "groovy",
          src: [
            "withCredentials([usernamePassword(credentialsId: 'registry', usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')]) {",
            "  // single quotes: the shell expands the variables, Groovy never sees the secret",
            "  sh 'echo \"$REG_PASS\" | docker login -u \"$REG_USER\" --password-stdin registry.example.com'",
            "}"
          ]
        },
        followups: [
          "Why are double-quoted sh strings with secrets dangerous?",
          "How would you scope credentials so team A can't use team B's?",
          "How would you integrate Jenkins with Vault?"
        ]
      },
      {
        id: "jenkins-security-plugins",
        cat: "Security and administration",
        level: "H",
        q: "Jenkins has a reputation for security problems. How do you run it securely?",
        a: [
          "Most Jenkins compromises come from three places: outdated core and plugins with published advisories, overly broad permissions, and the controller running untrusted code. So I keep core on the LTS line and update regularly, subscribe to the security advisories, and treat every plugin as attack surface: install only what we need, remove abandoned plugins, and check plugin health before adopting one.",
          "Access: SSO via SAML or OIDC, authorization with Role-based or folder-based matrix permissions so most users can only build and read their own folders, no anonymous read on anything internet-facing, and admin limited to a few people. Put Jenkins behind a VPN or an identity-aware proxy, not directly on the internet, and keep CSRF protection on.",
          "Code execution: zero executors on the controller; keep the Groovy sandbox and review script approvals carefully, because approving a signature can grant broad access; restrict who can edit trusted shared libraries and the script console, which is full remote code execution as the Jenkins user; do not let fork PRs run Jenkinsfile changes with credentials; and run agents as ephemeral, least-privileged pods so a compromised build cannot persist. I also ship the audit trail and access logs to the SIEM."
        ],
        followups: [
          "Why is the script console so dangerous?",
          "What does approving a script signature actually allow?",
          "How do you decide whether a plugin is safe to adopt?"
        ]
      },
      {
        id: "jenkins-jcasc",
        cat: "Security and administration",
        level: "M",
        q: "What is Jenkins Configuration as Code and how do you build a reproducible controller?",
        a: [
          "The Configuration as Code plugin, JCasC, configures Jenkins from YAML: security realm, authorization, global settings, clouds and agent templates, credentials references, shared library definitions and tool installations. Instead of clicking through Manage Jenkins, the controller's configuration lives in Git, gets reviewed in PRs and can be reapplied or reloaded.",
          "A reproducible controller has three versioned parts: a container image based on the official jenkins/jenkins LTS image with a pinned plugins.txt installed by jenkins-plugin-cli at build time, the JCasC YAML, and seed jobs or organization folders to create jobs, often via Job DSL. Secrets are not in the YAML; JCasC resolves variables from environment, files or Kubernetes secrets, or I use a Vault-backed credential provider.",
          "On Kubernetes the official Helm chart wires this together, mounting JCasC from ConfigMaps with a sidecar that reloads on change. The benefit shows up at upgrade and disaster time: a new controller can be stood up, tested and swapped in, and configuration drift from manual UI changes is visible and correctable."
        ],
        code: {
          lang: "yaml",
          src: [
            "jenkins:",
            "  systemMessage: 'Managed by JCasC - changes in the UI will be overwritten'",
            "  numExecutors: 0",
            "  securityRealm:",
            "    oic:",
            "      clientId: '${OIDC_CLIENT_ID}'",
            "      clientSecret: '${OIDC_CLIENT_SECRET}'",
            "unclassified:",
            "  globalLibraries:",
            "    libraries:",
            "      - name: ci-lib",
            "        defaultVersion: v3",
            "        retriever:",
            "          modernSCM:",
            "            scm:",
            "              git:",
            "                remote: https://git.example.com/platform/ci-lib.git",
            "# exact keys depend on plugin versions: export your live config to get the schema"
          ]
        },
        followups: [
          "How do you handle secrets referenced in JCasC?",
          "How do you discover the right YAML keys for a plugin?",
          "What is Job DSL and how does it relate to JCasC?"
        ]
      },
      {
        id: "jenkins-upgrades",
        cat: "Security and administration",
        level: "M",
        q: "How do you upgrade Jenkins core and plugins safely?",
        a: [
          "I track the LTS release line, read the LTS upgrade guide for each release, and check the Java requirement, because Jenkins raises its minimum Java version from time to time (current LTS lines need Java 21 or 25, so a Java 17 agent image left over from an old upgrade is a classic cause of agents failing to connect). Plugins are where breakage usually comes from, so plugin versions are pinned in plugins.txt and updated together with core, not clicked through the update center on a Friday.",
          "Process: build a new controller image with the new core and plugin versions, start it in a staging environment against a copy of JENKINS_HOME or with the same JCasC, check the logs for plugin load errors and the administrative monitors, run a representative set of pipelines, and then roll production during a quiet window after taking a backup or volume snapshot. Rollback is the previous image plus the snapshot, because some plugin upgrades migrate on-disk data in a way older versions cannot read.",
          "Before the window I enable quiet-down so running builds finish and no new builds start. Splitting into several smaller controllers helps here too: upgrade a low-risk team's controller first as a canary."
        ],
        steps: [
          "Read the LTS changelog and upgrade guide; confirm the Java version requirement.",
          "Update core and pinned plugins together in the image build.",
          "Test in staging with production-like config and representative pipelines.",
          "Snapshot JENKINS_HOME, put the controller in quiet-down mode.",
          "Deploy the new image, watch logs and administrative monitors, run smoke pipelines.",
          "Roll back with the previous image and snapshot if needed."
        ],
        followups: [
          "Why can rolling back plugins be harder than rolling them forward?",
          "How do you find plugins that are unmaintained or deprecated?",
          "How would you upgrade the Java runtime under Jenkins?"
        ]
      },
      // ---------- Troubleshooting ----------
      {
        id: "jenkins-stuck-queue",
        cat: "Troubleshooting",
        level: "M",
        q: "Scenario: builds are stuck in the queue with 'Waiting for next available executor'. What do you check?",
        a: [
          "The queue tooltip says why each item is waiting, so I read it first. Usually it is a label problem or a capacity problem. Label: the job asks for a label no online agent has, maybe because of a typo or a pod template name change, so it will wait forever. Capacity: all matching executors are busy, or agents are offline.",
          "With static agents I check the Nodes page for offline agents and why: disk space or temp space monitors taking them offline, a lost connection, or an agent JVM that died. With Kubernetes agents I look at the cloud: Jenkins' log for provisioning errors, kubectl get pods in the agent namespace for Pending pods (quota exceeded, insufficient CPU, image pull failures, a bad pod spec), and the container cap set on the cloud configuration, which silently limits concurrent agents.",
          "Other causes: a throttle or lockable resource held by a stuck build, a build blocked by 'do not allow concurrent builds', or many builds waiting in input steps while holding executors. The fixes match the cause, and long term I alert on queue length and wait time so we find out before developers do."
        ],
        code: {
          lang: "bash",
          src: [
            "kubectl -n jenkins-agents get pods --sort-by=.metadata.creationTimestamp | tail",
            "kubectl -n jenkins-agents describe pod POD_NAME | sed -n '/Events/,$p'",
            "kubectl -n jenkins-agents describe resourcequota",
            "# in Jenkins: Manage Jenkins > Nodes, and Manage Jenkins > System Log for the kubernetes plugin"
          ]
        },
        followups: [
          "How do you alert on Jenkins queue health?",
          "What does the container cap on a Kubernetes cloud control?",
          "How do input steps cause executor starvation?"
        ]
      },
      {
        id: "jenkins-slow-builds",
        cat: "Troubleshooting",
        level: "M",
        q: "Scenario: a pipeline that took 8 minutes now takes 35. How do you find out why?",
        a: [
          "I compare stage durations between a fast historical run and a slow recent one, using the stage view or the pipeline graph, so I know whether one stage regressed or everything got slower. Timestamps in the console log (the timestamps option) show where gaps are, including time before the first step, which is agent provisioning or the queue rather than the build itself.",
          "If one stage regressed, I check what changed: dependency cache lost (a new agent image or pod template without the cache volume means every build downloads the internet), tests that got slower or added retries, a slower registry or network path, or a test environment under contention. If everything got slower, I look at the agents (CPU throttling from new limits, noisy neighbours, a smaller instance type) and at the controller (GC pauses, disk I/O) because a struggling controller slows down every step's communication.",
          "Things that commonly cause it in Jenkins specifically: pipelines with heavy Groovy loops or huge log output, which the controller must process; archiving or stashing large files through the controller; and SCM checkout of the full history on every build. Fixes are caching, shallow clones, moving logic into scripts, and external artifact storage."
        ],
        followups: [
          "How would you keep dependency caches with ephemeral agents?",
          "How do you track build duration trends over time?",
          "How does excessive console output hurt the controller?"
        ]
      },
      {
        id: "jenkins-controller-hang",
        cat: "Troubleshooting",
        level: "H",
        q: "Scenario: the Jenkins UI becomes unresponsive every afternoon. How do you investigate?",
        a: [
          "A daily pattern suggests load: peak build hours, a scheduled job, a big scan of organization folders, or backups. While it is hung I capture evidence before restarting: several thread dumps a few seconds apart (jstack or jcmd Thread.print against the Jenkins PID, or the threadDump page if the UI responds at all), GC logs, heap usage, and host metrics for CPU and disk I/O.",
          "In thread dumps I look for many threads blocked on the same lock, which points at a plugin or a contended resource, and for request threads stuck in disk I/O, which points at JENKINS_HOME storage. If GC logs show long or back-to-back full GCs with the heap close to max, it is memory pressure: too many builds' history loaded, huge console logs, a leaking plugin. A heap dump analysed in Eclipse MAT shows what holds the memory.",
          "Common culprits I have seen: SCM polling hundreds of jobs at the same minute (switch to webhooks, or spread with the H syntax in cron specs), organization folder scans hitting API rate limits and blocking, too little heap for the number of jobs, network file systems under JENKINS_HOME, and a specific plugin bug that an upgrade fixes. I also ensure no builds run on the controller."
        ],
        code: {
          lang: "bash",
          src: [
            "PID=$(pgrep -f jenkins.war)",
            "for i in 1 2 3; do sudo -u jenkins jcmd $PID Thread.print > /tmp/td-$i.txt; sleep 5; done",
            "sudo -u jenkins jcmd $PID GC.heap_info",
            "iostat -xz 1 5     # is JENKINS_HOME disk saturated?"
          ]
        },
        followups: [
          "What does H in a Jenkins cron spec do?",
          "Why take several thread dumps instead of one?",
          "Why is NFS a bad idea for JENKINS_HOME?"
        ]
      },
      {
        id: "jenkins-flaky-agent-disconnects",
        cat: "Troubleshooting",
        level: "M",
        q: "Scenario: builds randomly fail with agent disconnects or ChannelClosedException. What are the usual causes?",
        a: [
          "The agent and controller communicate over a remoting channel, so anything that kills either end or the connection shows up this way. First suspect is the agent being killed: on Kubernetes the pod was OOMKilled (the build or the jnlp container exceeded its memory limit), evicted for node pressure, or the node was scaled down or preempted, which is common with spot instances. kubectl get events and the pod's last state tell me which.",
          "Second suspect is the network: load balancers or proxies with idle timeouts cutting long-lived TCP connections, NAT timeouts, or a controller restart. WebSocket agents through an ingress need the ingress timeout raised. Ping thread settings and TCP keepalives help with idle cutoffs.",
          "Third is the controller side: long GC pauses can make the controller miss pings and drop the agent. For spot-based agents I make builds resilient: smaller jobs, the retry option with conditions for agent loss in declarative pipelines, and a PodDisruptionBudget or a non-spot pool for long or critical builds."
        ],
        followups: [
          "How does the jnlp container's memory limit affect builds?",
          "How would you run CI agents on spot instances safely?",
          "What does the retry condition for agent loss do?"
        ]
      },
      {
        id: "jenkins-docker-builds",
        cat: "Pipelines",
        level: "M",
        q: "How do you build container images in Jenkins, especially on Kubernetes agents?",
        a: [
          "On VM agents with Docker installed, the Docker Pipeline plugin or plain docker build works, but every build shares the host's daemon, which is root-equivalent and a shared cache that builds can poison. On Kubernetes, mounting the node's Docker or containerd socket is a serious security hole, and Docker-in-Docker requires privileged pods.",
          "So on Kubernetes I use a daemonless builder in the agent pod: Kaniko executes Dockerfile steps in user space and pushes directly to the registry, rootless BuildKit through buildctl gives BuildKit features with remote cache, and Buildah is another option. Each builds without privileged mode. Note that Kaniko's upstream project was archived by Google in 2025, with community forks continuing it, so for new setups I lean toward BuildKit.",
          "Alternatively, a remote BuildKit service shared by all builds keeps cache warm and moves the heavy work off agent pods. Registry credentials come from a Kubernetes secret mounted as a docker config, or better, workload identity to the cloud registry."
        ],
        followups: [
          "Why is mounting the Docker socket into an agent pod dangerous?",
          "How do you get layer caching with ephemeral Kaniko or BuildKit builds?",
          "How would you sign the image after building it?"
        ]
      },
      // ---------- Migration ----------
      {
        id: "jenkins-migrate-gha",
        cat: "Migration and strategy",
        level: "H",
        q: "Your company wants to migrate from Jenkins to GitHub Actions. How do you plan and execute it?",
        a: [
          "I start with an inventory: how many jobs, which are actually used (build history tells me), which plugins and shared library steps they rely on, what credentials they use, and what runs on special agents such as hardware, Windows, macOS or inside private networks. GitHub's Actions Importer can audit a Jenkins instance and produce draft workflow conversions, which is a good starting point but not a finished product.",
          "Then I map concepts: Jenkinsfile stages to jobs and steps, shared libraries to reusable workflows and composite actions in a central repo, agents and labels to GitHub-hosted runners or self-hosted runners (Actions Runner Controller on Kubernetes for private network access), credentials to environment and organization secrets or better, OIDC federation to the cloud so there are no long-lived keys, input approvals to environments with required reviewers, and lockable resources to concurrency groups.",
          "Execution is incremental: build the platform pieces first (runners, reusable workflows, OIDC roles, policies), migrate a few friendly teams as pilots, run both systems in parallel for a period per repo comparing results, then cut over repo by repo and make Jenkins jobs read-only. The long tail is the hard part: complex pipelines with custom Groovy, jobs nobody owns, and things Jenkins did besides CI, like cron jobs and ops scripts. I would set a decommission date, keep the old build history archived, and measure success by lead time and CI cost rather than just count of migrated repos."
        ],
        steps: [
          "Inventory jobs, usage, plugins, credentials and special agents.",
          "Run an automated audit and draft conversion with Actions Importer.",
          "Build the platform: runners, reusable workflows, OIDC, org policies.",
          "Pilot with a few teams; run both systems in parallel.",
          "Migrate repo by repo; make Jenkins jobs read-only after cutover.",
          "Handle the long tail and non-CI jobs; archive history; decommission."
        ],
        followups: [
          "What Jenkins features have no direct equivalent in Actions?",
          "How do you give Actions runners access to private networks safely?",
          "How would you convince teams with complex pipelines to move?"
        ]
      },
      {
        id: "jenkins-vs-alternatives",
        cat: "Migration and strategy",
        level: "M",
        q: "When would you still choose Jenkins over GitHub Actions or GitLab CI today?",
        a: [
          "Jenkins' strengths are flexibility and control: it is self-hosted, runs anywhere including air-gapped networks, works with any SCM, has a huge plugin ecosystem, and can model very complex pipelines and integrations with legacy systems. Organizations with heavy regulation, on-prem constraints, or large existing investments in shared libraries can have good reasons to stay.",
          "The costs are operational: you run, patch, back up and scale the controller, manage plugin compatibility and the security advisories that come with it, and Groovy pipelines have a learning curve and debugging pain. Hosted CI integrated with the code platform gives PR integration, secrets, OIDC, marketplace actions and runner autoscaling with far less operational work.",
          "So for a new team on GitHub or GitLab, I would choose their native CI. I would keep Jenkins where its flexibility is actually used or migration cost is not justified yet, and in either case I would make it as boring as possible: JCasC, pinned plugins, ephemeral agents, shared libraries with tests."
        ],
        followups: [
          "What would make you migrate a healthy Jenkins setup anyway?",
          "How do the costs compare for a 200-engineer company?",
          "How does Tekton or Argo Workflows fit into this picture?"
        ]
      },
      {
        id: "jenkins-pipeline-observability",
        cat: "Architecture and scaling",
        level: "M",
        q: "How do you monitor Jenkins and measure the health of your CI?",
        a: [
          "Two levels. Platform health: controller JVM heap and GC, thread count, HTTP response times, queue length and wait time, executor utilization, agent provisioning failures, disk space on JENKINS_HOME. The Prometheus metrics plugin exposes these for Grafana dashboards and alerts; the OpenTelemetry plugin can export builds as traces, which makes it easy to see which stages are slow across all pipelines.",
          "CI effectiveness: build duration percentiles per pipeline, queue time, success and failure rates, flaky test rates, and time to fix a broken main. These connect to DORA metrics such as lead time for changes, and they show whether the platform team's work actually helps developers.",
          "I alert on symptoms developers feel, queue wait time above a threshold or controller response time, rather than on every failed build, and I give teams their own dashboards so they see their pipelines' trends."
        ],
        followups: [
          "Which three Jenkins metrics would you alert on first?",
          "How would you detect flaky tests systematically?",
          "How does tracing builds with OpenTelemetry help?"
        ]
      }
    ]
  }
]);
