// Kubernetes interview question bank (original content).
// Format: plain JS, double-quoted strings only. Consumed as window.DEVOPS_K8S_QA.
window.DEVOPS_K8S_QA = [
  // ===================== Upgrades and maintenance =====================
  {
    id: "k8s-upgrade-kubeadm",
    cat: "Upgrades and maintenance",
    level: "M",
    q: "Walk me through upgrading a kubeadm cluster from 1.33 to 1.34 with zero downtime.",
    a: [
      "I treat it as two phases: control plane first, then workers, always one minor version at a time. Before touching anything I take an etcd snapshot, read the 1.34 changelog for removed APIs and changed defaults, confirm my CNI, CSI driver, ingress or Gateway controller and other add-ons support 1.34, and check that every workload with more than one replica has a PodDisruptionBudget that still allows at least one eviction.",
      "On the first control plane node I switch the package repository to the v1.34 channel on pkgs.k8s.io (the repos are per minor version, which is a common gotcha), upgrade only the kubeadm package, run kubeadm upgrade plan to see the target and any manual steps, then kubeadm upgrade apply v1.34.x. That rewrites the static pod manifests for the API server, controller manager and scheduler, upgrades CoreDNS and kube-proxy, and by default renews control plane certificates. On the remaining control plane nodes I run kubeadm upgrade node instead of apply. After each node I drain it, upgrade kubelet and kubectl, restart kubelet and uncordon.",
      "Workers go one at a time or in small batches: drain, upgrade kubeadm, kubeadm upgrade node (which refreshes the local kubelet config), upgrade kubelet, restart, uncordon, and wait until the node is Ready and its pods are healthy before moving on. Zero downtime really comes from the workloads, not kubeadm: multiple replicas spread across nodes, readiness probes that are honest, PDBs, and graceful shutdown handling. A stack behind a single replica will blip no matter how careful the upgrade is.",
      "Version skew matters if this takes days: the API server must be upgraded first, controller manager and scheduler may not be newer than the API server, and kubelets can lag the API server by up to three minors but must never be newer. Skipping a minor (1.32 straight to 1.34) is not supported by kubeadm."
    ],
    steps: [
      "Snapshot etcd and back up /etc/kubernetes on every control plane node.",
      "Scan for deprecated or removed APIs and confirm add-on compatibility with 1.34.",
      "Point the package repo at the v1.34 channel and upgrade kubeadm on the first control plane node.",
      "Run kubeadm upgrade plan, then kubeadm upgrade apply v1.34.x.",
      "Drain the node, upgrade kubelet and kubectl, restart kubelet, uncordon.",
      "Repeat on other control plane nodes using kubeadm upgrade node.",
      "Upgrade workers one at a time: drain, kubeadm upgrade node, kubelet, uncordon, verify.",
      "Upgrade add-ons (CNI, CSI, ingress or Gateway controller) and run smoke tests."
    ],
    code: {
      lang: "bash",
      src: [
        "# first control plane node (Debian/Ubuntu example)",
        "sudo sed -i 's/v1.33/v1.34/' /etc/apt/sources.list.d/kubernetes.list",
        "sudo apt-get update && sudo apt-mark unhold kubeadm",
        "sudo apt-get install -y kubeadm='1.34.*' && sudo apt-mark hold kubeadm",
        "sudo kubeadm upgrade plan",
        "sudo kubeadm upgrade apply v1.34.2   # use the exact patch version you validated",
        "",
        "# then kubelet on that node",
        "kubectl drain cp-1 --ignore-daemonsets --delete-emptydir-data",
        "sudo apt-mark unhold kubelet kubectl && sudo apt-get install -y kubelet='1.34.*' kubectl='1.34.*'",
        "sudo apt-mark hold kubelet kubectl",
        "sudo systemctl daemon-reload && sudo systemctl restart kubelet",
        "kubectl uncordon cp-1",
        "",
        "# other control plane nodes and every worker",
        "sudo kubeadm upgrade node"
      ]
    },
    followups: [
      "What breaks if you upgrade a worker kubelet before the control plane?",
      "How would you automate this across 200 nodes?",
      "What does kubeadm upgrade apply actually change on disk?"
    ]
  },
  {
    id: "k8s-version-skew-policy",
    cat: "Upgrades and maintenance",
    level: "E",
    q: "What is the Kubernetes version skew policy and why does it dictate upgrade order?",
    a: [
      "The skew policy defines which component versions are allowed to talk to each other. The API server is the reference point: in an HA control plane, API server instances may differ by at most one minor version. The controller manager, scheduler and cloud controller manager must not be newer than the API servers they talk to and may be one minor older. kubelet must never be newer than the API server and may be up to three minors older. kubectl is supported within one minor version either side of the API server.",
      "That is why the order is always control plane first, then nodes. If you upgraded a kubelet first it would be newer than the API server and could rely on fields or behaviour the server does not understand. The three-minor kubelet window is what lets you upgrade a control plane several times while leaving node pools for a later maintenance window, although I would not run at the edge of the window for long.",
      "A practical gotcha: the skew allowance does not let you skip minors on the control plane itself. You still upgrade the API server 1.32 to 1.33 to 1.34 in sequence, even if kubelets stay behind."
    ],
    followups: [
      "Can a 1.31 kubelet join a 1.34 control plane?",
      "Where does kube-proxy fit in the skew rules?"
    ]
  },
  {
    id: "k8s-managed-upgrades",
    cat: "Upgrades and maintenance",
    level: "M",
    q: "How do upgrades differ on EKS, GKE and AKS, and what strategies do you use for node pools?",
    a: [
      "On all three the provider upgrades the control plane for you, one minor at a time, and you are responsible for node pools and add-ons. On EKS you trigger the control plane upgrade (console, eksctl, Terraform), then update managed add-ons such as VPC CNI, CoreDNS, kube-proxy and the EBS CSI driver to versions compatible with the new release, then roll managed node groups or let Karpenter replace nodes by bumping the AMI. GKE has release channels and maintenance windows and can auto-upgrade both control plane and nodes; AKS has auto-upgrade channels and planned maintenance configuration.",
      "For nodes there are two main strategies. Surge (rolling) upgrades add extra nodes, cordon and drain old ones in batches and respect PDBs; tuning max surge trades speed against cost and capacity. Blue/green replaces a whole pool: create a new pool on the new version, cordon the old pool, drain it gradually, soak, and delete the old pool only when happy. GKE offers blue/green as a built-in node pool upgrade strategy with a soak period; on EKS and AKS I usually implement it as create-new-node-group, migrate, delete-old.",
      "Blue/green costs roughly double capacity during the window but gives an instant rollback path, because the old nodes are still there and just cordoned. Surge is cheaper but rollback means another rolling replacement. For stateful or latency-sensitive pools I lean blue/green; for stateless general pools, surge.",
      "Gotchas: providers enforce end-of-support dates and may force-upgrade you, PDBs with zero allowed disruptions can stall node pool upgrades (GKE and AKS respect them up to a timeout, then may proceed), and add-ons managed outside the provider (ingress controllers, service meshes, operators) are entirely your job."
    ],
    followups: [
      "How do you handle a PDB that blocks a managed node group upgrade?",
      "How does Karpenter drift detection help with node upgrades?",
      "What is EKS extended support and why does it matter for cost?"
    ]
  },
  {
    id: "k8s-drain-nodes-safely",
    cat: "Upgrades and maintenance",
    level: "E",
    q: "How do you safely take a node out of service, and what can stop a drain?",
    a: [
      "kubectl cordon marks the node unschedulable so nothing new lands there. kubectl drain cordons and then evicts pods through the Eviction API, which means PodDisruptionBudgets are honoured. Typical flags are --ignore-daemonsets (DaemonSet pods would just be recreated), --delete-emptydir-data (acknowledging that emptyDir contents are lost) and --timeout so the command does not hang forever.",
      "Things that stop or stall a drain: a PDB with zero allowed disruptions (for example minAvailable equals replicas, or a single-replica app with minAvailable 1), bare pods not managed by a controller (drain refuses unless you pass --force, and those pods are gone for good), pods with local storage without the emptyDir flag, and pods with long terminationGracePeriodSeconds or stuck preStop hooks.",
      "I avoid --disable-eviction because it deletes pods directly and bypasses PDBs. If a PDB blocks, I look at why: usually the app is under-replicated or its pods are not Ready. For PDBs guarding unhealthy pods, setting unhealthyPodEvictionPolicy: AlwaysAllow lets already-broken pods be evicted so they cannot block maintenance."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl cordon node-7",
        "kubectl drain node-7 --ignore-daemonsets --delete-emptydir-data --timeout=10m",
        "# what is blocking?",
        "kubectl get pdb -A",
        "kubectl get pods -A --field-selector spec.nodeName=node-7",
        "# bring it back",
        "kubectl uncordon node-7"
      ]
    },
    followups: [
      "What is the difference between minAvailable and maxUnavailable in a PDB?",
      "Why might drain succeed but the app still have downtime?"
    ]
  },
  {
    id: "k8s-deprecated-api-removal",
    cat: "Upgrades and maintenance",
    level: "M",
    q: "How do you find and fix usage of deprecated or removed APIs before an upgrade?",
    a: [
      "The trap is that kubectl get always shows objects in the server's preferred version, so looking at live objects tells you nothing about which version clients are sending. What matters is what your manifests, Helm charts and controllers request. I check three sources: static scans of the repo and rendered charts with tools like pluto or kubent, the API server metric apiserver_requested_deprecated_apis which records which deprecated group/version/resource were actually requested, and audit logs, where deprecated requests carry the annotation k8s.io/deprecated and a removed-release annotation, letting me find the exact user agent and service account.",
      "Fixing is mostly rewriting manifests to the new apiVersion; the kubectl convert plugin can help with mechanical conversion, but schema changes (for example required fields that were optional before) need human review. Helm releases are a special case: if a release's stored manifest references a removed API, helm upgrade can fail even after you fix the chart, and the helm mapkubeapis plugin rewrites the stored release metadata.",
      "Existing objects in etcd are not a problem because the API server stores them in a storage version and serves them in any supported version. The risk is pipelines, operators and old CRD-based tools that still call the removed version and break on day one after the upgrade."
    ],
    code: {
      lang: "bash",
      src: [
        "# static scan of manifests and live Helm releases",
        "pluto detect-files -d ./manifests --target-versions k8s=v1.34.0",
        "pluto detect-helm -o wide",
        "# what clients actually requested since the API server started",
        "kubectl get --raw /metrics | grep apiserver_requested_deprecated_apis"
      ]
    },
    followups: [
      "Why does kubectl get show a resource in the new version even though your chart uses the old one?",
      "How do you handle CRDs that drop a served version?"
    ]
  },
  {
    id: "k8s-etcd-backup-restore",
    cat: "Upgrades and maintenance",
    level: "H",
    q: "How do you back up and restore etcd for a kubeadm cluster, and what are the pitfalls?",
    a: [
      "Backup is an etcdctl snapshot save against one healthy member using the etcd client certificates, followed by verifying the snapshot and shipping it off the node, encrypted, on a schedule. I also keep /etc/kubernetes/pki because a snapshot without the cluster CA means every client certificate becomes useless on a rebuilt cluster. If encryption at rest is enabled, the EncryptionConfiguration and its keys must be backed up too, otherwise Secrets in the snapshot are unreadable.",
      "Restore is destructive and cluster-wide. I stop the API servers (move the kube-apiserver static pod manifest out of the manifests directory) and etcd on every control plane node, then run etcdutl snapshot restore on each member with that member's name, the full initial-cluster list and a fresh data directory, point the etcd static pod at the new data dir, start etcd, then the API servers. The restore creates a new cluster ID, so every member must be restored from the same snapshot; you cannot mix restored and old members.",
      "Pitfalls: restoring rewinds the cluster in time, so controllers will reconcile toward old state, nodes and pods created since the snapshot vanish from the API, and objects like Leases and Endpoints may be stale; I restart kube-controller-manager, scheduler and often kubelets afterwards. Persistent volumes are not in etcd, so cloud disks created after the snapshot become orphans. On managed services you cannot touch etcd at all, which is why I prefer Velero-style resource backups plus GitOps as the primary recovery path and treat etcd snapshots as the self-managed last resort."
    ],
    code: {
      lang: "bash",
      src: [
        "export ETCDCTL_API=3",
        "etcdctl --endpoints=https://127.0.0.1:2379 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key snapshot save /backup/etcd-$(date +%F-%H%M).db",
        "etcdutl snapshot status /backup/etcd-2026-12-01-0200.db -w table",
        "",
        "# restore on each member (stop kube-apiserver and etcd first)",
        "etcdutl snapshot restore /backup/etcd-2026-12-01-0200.db --name cp-1 --initial-cluster cp-1=https://10.0.0.11:2380,cp-2=https://10.0.0.12:2380,cp-3=https://10.0.0.13:2380 --initial-advertise-peer-urls https://10.0.0.11:2380 --data-dir /var/lib/etcd-restored",
        "# then edit /etc/kubernetes/manifests/etcd.yaml hostPath to /var/lib/etcd-restored"
      ]
    },
    followups: [
      "How often would you snapshot, and how do you test restores?",
      "What happens to PersistentVolumes after an etcd restore?",
      "Why use etcdutl rather than etcdctl for restore?"
    ]
  },
  {
    id: "k8s-cert-expiry-renew",
    cat: "Upgrades and maintenance",
    level: "M",
    q: "Your kubeadm cluster's API server started rejecting connections with x509 expired errors. What happened and how do you fix and prevent it?",
    a: [
      "kubeadm issues control plane leaf certificates valid for one year; the CA is valid for ten. Clusters that are upgraded at least yearly never notice because kubeadm upgrade renews them, but a cluster left alone for a year will see the API server, etcd peer and client certs and the admin, controller-manager and scheduler kubeconfigs expire together.",
      "To fix: run kubeadm certs check-expiration to confirm, then kubeadm certs renew all on each control plane node. Renewal only writes new files; the static pods keep the old certs in memory, so I restart them by moving the manifests out of /etc/kubernetes/manifests and back; restarting kubelet alone does not reliably restart those containers. Then copy the regenerated admin.conf to my kubeconfig. Kubelet client certificates rotate automatically if rotation is enabled, which it is by default with kubeadm; kubelet serving certs only rotate if serverTLSBootstrap is on and someone approves the CSRs.",
      "Prevention: alert on certificate expiry (kube-state-metrics or a blackbox probe on the API server cert, or the apiserver_client_certificate_expiration metrics), upgrade at least yearly, and put a calendar reminder on the ten-year CA because rotating a CA is a much bigger job."
    ],
    code: {
      lang: "bash",
      src: [
        "sudo kubeadm certs check-expiration",
        "sudo kubeadm certs renew all",
        "# restart static pods so they load the new certs",
        "sudo mkdir -p /tmp/manifests && sudo mv /etc/kubernetes/manifests/*.yaml /tmp/manifests/",
        "sleep 20 && sudo mv /tmp/manifests/*.yaml /etc/kubernetes/manifests/",
        "sudo cp /etc/kubernetes/admin.conf ~/.kube/config"
      ]
    },
    followups: [
      "How would you rotate the cluster CA itself?",
      "Why do kubelet serving certificates need CSR approval?"
    ]
  },
  {
    id: "k8s-upgrade-rollback",
    cat: "Upgrades and maintenance",
    level: "H",
    q: "An upgrade to the new minor version went wrong. Can you roll back, and how?",
    a: [
      "Kubernetes does not officially support downgrading the control plane across minor versions. Once the new API server has written objects to etcd in a newer storage version, or migrated resources, an older API server may not be able to read them. So the honest answer is that rollback is designed in before the upgrade, not improvised after.",
      "For self-managed clusters the real rollback is: etcd snapshot taken immediately before the upgrade, the old /etc/kubernetes directory and package versions recorded, and the ability to reinstall the old binaries and restore etcd. kubeadm itself keeps backups of the previous static pod manifests and etcd data under /etc/kubernetes/tmp during apply, and if apply fails partway it attempts an automatic rollback of that node. For a failure after a successful apply I would rather roll forward with a fix (a patch release, a config change, a reverted feature gate) than restore etcd and lose everything written since.",
      "Node-level rollback is easy because kubelets can be older than the API server: drain, reinstall the previous kubelet, uncordon, or in managed clouds keep the old node pool around in a blue/green upgrade and move workloads back. Managed control planes (EKS, GKE, AKS) cannot be downgraded at all, which is why I rehearse upgrades on a staging cluster with the same add-ons and run conformance or smoke tests before production."
    ],
    followups: [
      "What is the storage version migration and why does it make downgrades risky?",
      "How do you design a staging cluster that actually catches upgrade issues?"
    ]
  },
  {
    id: "k8s-upgrade-addons-crds",
    cat: "Upgrades and maintenance",
    level: "M",
    q: "How do you upgrade cluster add-ons such as the CNI, CoreDNS, ingress controllers and CRDs?",
    a: [
      "Add-ons have their own compatibility matrices, so I check each one against the target Kubernetes version before the cluster upgrade, and sometimes the add-on must be upgraded first (for example a CNI release that supports both the old and new versions). I manage them declaratively with Helm or GitOps so the version is in Git and rolling back is a revert.",
      "CNI upgrades are the riskiest because they touch every node's datapath. I read the upgrade notes, test on staging, and roll the DaemonSet with a conservative maxUnavailable; some CNIs (Cilium for example) provide pre-flight checks and need specific steps between minor versions. CoreDNS is upgraded by kubeadm, but if I have customised the Corefile I diff it, because plugins get deprecated. Ingress or Gateway controllers I upgrade with at least two replicas and a PDB, watching 5xx rates during the rollout.",
      "CRDs are the classic gotcha: Helm installs CRDs from the crds directory only on first install and never upgrades or deletes them, so operators often require applying new CRDs manually or with a separate chart before upgrading the controller. CRD version changes need care: a new storage version means existing objects stay in the old version until rewritten, and removing a served version breaks clients still using it. Deleting a CRD deletes every custom resource of that type, so I never let tooling prune CRDs automatically."
    ],
    followups: [
      "How would you roll back a CNI upgrade that broke pod networking on some nodes?",
      "What is a conversion webhook and when is it needed?"
    ]
  },
  {
    id: "k8s-os-patching-nodes",
    cat: "Upgrades and maintenance",
    level: "E",
    q: "How do you handle OS and kernel patching for Kubernetes worker nodes?",
    a: [
      "I prefer immutable nodes: bake a new image (or use the provider's updated node image), roll it out by replacing nodes, and never patch in place. On EKS that means a new AMI in the launch template or Karpenter's node class; on GKE and AKS node image upgrades do the same. Replacement guarantees every node matches a tested image and avoids configuration drift.",
      "If nodes are long-lived (bare metal, on-prem), I patch in place with a controlled reboot loop: cordon, drain, apply updates, reboot, wait for Ready, uncordon, next node. Kured (the Kubernetes reboot daemon) automates this by watching for a reboot-required sentinel and taking a cluster-wide lock so only one node reboots at a time, honouring PDBs through drain.",
      "Gotchas: pin and hold the kubelet, kubeadm and container runtime packages so an unattended OS upgrade does not bump them; check that the kernel and cgroup v2 configuration remain supported; and watch for containerd major upgrades shipped by the distro, because a runtime change deserves its own test."
    ],
    followups: [
      "How do you stop two nodes from rebooting at the same time?",
      "What does Karpenter's drift feature do when the AMI changes?"
    ]
  },
  {
    id: "k8s-zero-downtime-checklist",
    cat: "Upgrades and maintenance",
    level: "H",
    q: "Give me your zero-downtime upgrade checklist for a production cluster.",
    a: [
      "Before: read release notes and the deprecation guide; scan for removed APIs in manifests, Helm releases and audit logs; confirm add-on and operator compatibility; take and verify an etcd snapshot (or a Velero backup on managed clusters); rehearse on a staging cluster that mirrors production add-ons; and freeze unrelated changes during the window.",
      "Workload readiness: every critical Deployment runs at least two replicas spread across nodes and zones with topology spread or anti-affinity; PDBs exist and allow at least one disruption; readiness probes reflect real readiness; apps handle SIGTERM and have a preStop delay so load balancers deregister them before they stop accepting connections; and terminationGracePeriodSeconds is long enough to finish in-flight work.",
      "During: control plane first, then nodes in small batches or blue/green; watch API server error rates and latency, pod restarts, 5xx at the edge and pending pods; ensure spare capacity exists so evicted pods can reschedule. After: run smoke tests, check that CoreDNS, CNI and controllers are healthy, confirm no pods are stuck Pending, and review events for warnings.",
      "The two things that most often cause downtime in my experience are single-replica dependencies nobody noticed and load balancers that keep sending traffic to terminating pods, so I explicitly check both."
    ],
    followups: [
      "Why does a preStop sleep help with zero-downtime rollouts?",
      "How do you verify there is enough spare capacity before draining?"
    ]
  },

  // ===================== Architecture and internals =====================
  {
    id: "k8s-kubectl-apply-flow",
    cat: "Architecture and internals",
    level: "M",
    q: "Describe what happens end to end when you run kubectl apply on a Deployment manifest.",
    a: [
      "kubectl reads the kubeconfig, authenticates to the API server over TLS, and sends the object. With client-side apply it computes a three-way merge using the last-applied-configuration annotation; with server-side apply (--server-side) it sends the full intent and the server tracks field ownership in managedFields. The API server authenticates the caller, authorises them with RBAC, then runs the admission chain: mutating admission (built-in plugins and mutating webhooks), schema validation, then validating admission (built-in, ValidatingAdmissionPolicy and validating webhooks). The object is persisted to etcd and a watch event is emitted.",
      "Controllers react through watches. The Deployment controller sees the new or changed Deployment and creates or updates a ReplicaSet with the new pod template hash. The ReplicaSet controller sees desired replicas greater than current and creates Pod objects. Those pods have no nodeName, so the scheduler picks them up, filters and scores nodes, and writes a binding.",
      "The kubelet on the chosen node watches for pods bound to it, pulls images through the container runtime via CRI, asks the CNI plugin to set up networking, mounts volumes (via the CSI driver), starts init and sidecar containers, then app containers, and reports status back. Once readiness probes pass, the EndpointSlice controller adds the pod IP to matching Services, and kube-proxy or the eBPF datapath updates forwarding rules on every node.",
      "Nothing in this chain is a direct call; every component reconciles from the API server's state, which is why the system tolerates components restarting at any point."
    ],
    followups: [
      "What is the difference between client-side and server-side apply?",
      "Where would a mutating webhook change the pod and how would you see it?"
    ]
  },
  {
    id: "k8s-scheduler-filter-score",
    cat: "Architecture and internals",
    level: "M",
    q: "How does the kube-scheduler decide where a pod runs?",
    a: [
      "The scheduler watches for pods with no nodeName and runs them through a plugin-based framework. Pre-filter and filter plugins remove nodes that cannot run the pod: insufficient allocatable CPU or memory based on requests (not actual usage), node selectors and required node affinity, taints without matching tolerations, port conflicts, volume topology and attach limits, and required inter-pod affinity or anti-affinity and topology spread constraints with whenUnsatisfiable DoNotSchedule.",
      "Scoring plugins then rank the survivors: balanced resource allocation, least or most allocated, preferred affinities, image locality, soft topology spread. Scores are weighted and summed and the highest node wins, with ties broken randomly. In large clusters the scheduler only evaluates a percentage of feasible nodes for performance.",
      "If no node fits, the pod stays Pending with a FailedScheduling event that summarises why each node was rejected, and the PostFilter stage tries preemption if the pod has higher priority than some running pods. The final step is the bind, which writes nodeName via the binding subresource. Because scheduling is based on requests, pods with no requests can pile onto one node, which is a common cause of noisy neighbours."
    ],
    followups: [
      "How would you write or configure a custom scheduling profile?",
      "Why might a node with low actual CPU usage still be rejected?"
    ]
  },
  {
    id: "k8s-controller-reconcile",
    cat: "Architecture and internals",
    level: "E",
    q: "What is a controller's reconcile loop and why is it level-triggered?",
    a: [
      "A controller continuously compares desired state (the spec stored in the API server) with observed state and takes actions to close the gap. It uses informers, which list and then watch resources and keep a local cache, and a work queue of object keys. Each reconcile call reads the current object from cache, works out what should exist, and creates, updates or deletes things to match, then writes status.",
      "Level-triggered means the controller reacts to the current state, not to the specific event that happened. If it misses an event, crashes, or receives events out of order, the next reconcile still converges because it recomputes from scratch. That is also why reconcile logic must be idempotent: running it twice should have the same effect as once.",
      "Practical consequences: controllers periodically resync, failures are retried with backoff from the work queue, and owner references plus finalizers let controllers clean up dependents and external resources safely."
    ],
    followups: [
      "What is the role of a finalizer in a controller?",
      "How do informers reduce load on the API server?"
    ]
  },
  {
    id: "k8s-etcd-quorum",
    cat: "Architecture and internals",
    level: "M",
    q: "What role does etcd play, how does quorum work, and why do we run an odd number of members?",
    a: [
      "etcd is the only stateful component of the control plane: a strongly consistent key-value store that holds every API object. The API server is the only client; it relies on etcd's watch for change notifications and on its revision numbers for resourceVersion and optimistic concurrency.",
      "etcd uses Raft. A leader handles writes and replicates them; a write is committed only once a majority (quorum) of members acknowledge it. With N members quorum is floor(N/2)+1, so 3 members tolerate one failure and 5 tolerate two. An even number adds no tolerance: 4 members need 3 for quorum and still only survive one failure, while adding another machine that can fail and more replication latency. That is why 3 or 5 is standard and 7 is rare.",
      "Operational points: etcd is very sensitive to disk fsync latency, so it needs fast SSDs and ideally dedicated disks; network latency between members limits how far apart you can spread them (same region, different zones is fine, cross-continent is not); the default backend quota is around 2 GiB and exceeding it puts etcd into alarm and read-only, so compaction and defragmentation matter. Losing quorum makes the API read-only or unavailable, but running workloads keep running because kubelets and the datapath do not need etcd to serve traffic."
    ],
    followups: [
      "What happens to running pods if etcd loses quorum?",
      "How would you replace a failed etcd member?"
    ]
  },
  {
    id: "k8s-kubelet-cri",
    cat: "Architecture and internals",
    level: "E",
    q: "Explain the relationship between the kubelet, the container runtime and CRI.",
    a: [
      "The kubelet is the node agent. It watches the API server for pods assigned to its node, makes them run, runs probes, mounts volumes, and reports node and pod status. It does not run containers itself; it talks to a container runtime over the Container Runtime Interface, a gRPC API with image and runtime services.",
      "containerd and CRI-O are the common CRI runtimes. They pull images, create pod sandboxes and containers, and delegate the low-level work to an OCI runtime such as runc (or crun, or a sandboxed runtime like gVisor or Kata selected via RuntimeClass). Dockershim was removed in 1.24, so Docker Engine is no longer used directly as a runtime; images built with Docker still work because they are OCI images.",
      "For debugging on the node I use crictl, which talks to the runtime through CRI, rather than docker. The kubelet and runtime must agree on the cgroup driver (systemd is the recommended choice with cgroup v2), and a mismatch is a classic cause of kubelet failing to start or pods behaving oddly."
    ],
    code: {
      lang: "bash",
      src: [
        "sudo crictl ps -a              # containers, including exited ones",
        "sudo crictl pods               # pod sandboxes",
        "sudo crictl logs CONTAINER_ID",
        "sudo journalctl -u kubelet -f  # kubelet logs",
        "sudo journalctl -u containerd --since '10 min ago'"
      ]
    },
    followups: [
      "What is a RuntimeClass used for?",
      "Why might you choose CRI-O over containerd or vice versa?"
    ]
  },
  {
    id: "k8s-admission-chain",
    cat: "Architecture and internals",
    level: "H",
    q: "Explain the API server admission chain, including webhooks and ValidatingAdmissionPolicy. What can go wrong?",
    a: [
      "After authentication and authorisation, a write request goes through mutating admission, then object schema validation, then validating admission, and only then is persisted. Mutating admission includes built-in plugins (for example DefaultStorageClass, ServiceAccount, LimitRanger) and MutatingWebhookConfigurations that return JSON patches, which is how sidecar injectors and defaulting policies work. Validating admission includes built-ins like ResourceQuota and PodSecurity, ValidatingAdmissionPolicy (CEL expressions evaluated in-process, stable since 1.30), and ValidatingWebhookConfigurations.",
      "Webhooks are external HTTPS calls, so they add latency and a dependency. The key knobs are failurePolicy (Fail blocks requests if the webhook is down; Ignore lets them through), timeoutSeconds, namespaceSelector and objectSelector to limit scope, sideEffects, and reinvocationPolicy for mutating webhooks that need to see other webhooks' changes.",
      "The classic outage: a webhook with failurePolicy Fail and a broad scope whose backing pods are down. Now nobody can create pods, including the webhook's own replacement pods, and sometimes even kube-system components. Mitigations are excluding kube-system and the webhook's own namespace via namespaceSelector, running the webhook with multiple replicas and a PDB, setting short timeouts, and preferring in-process ValidatingAdmissionPolicy for simple rules since it has no network dependency. To recover, delete or edit the webhook configuration."
    ],
    followups: [
      "When would you choose a webhook over ValidatingAdmissionPolicy?",
      "How do you debug which admission component rejected a request?"
    ]
  },
  {
    id: "k8s-leader-election",
    cat: "Architecture and internals",
    level: "M",
    q: "How does leader election work for control plane components and custom controllers?",
    a: [
      "In an HA control plane you run several kube-controller-manager and kube-scheduler instances, but only one of each should act at a time, otherwise they would fight. They coordinate through a Lease object in kube-system: the leader periodically renews the lease (holderIdentity and renewTime), and others wait. If the leader stops renewing within the lease duration, another candidate acquires it.",
      "Key parameters are lease duration, renew deadline and retry period. Shorter values give faster failover but more API traffic and higher risk of flapping when the API server is slow. If the API server or etcd is struggling, leaders can lose their lease, exit and restart, which shows up as controller-manager restarts. Custom operators built with controller-runtime use the same mechanism, so running two replicas of an operator is safe and gives quick failover.",
      "The API server itself is active-active and does not use leader election; it is stateless behind a load balancer. etcd has its own Raft leader election, unrelated to Leases."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl -n kube-system get lease",
        "kubectl -n kube-system get lease kube-controller-manager -o yaml | grep -E 'holderIdentity|renewTime'"
      ]
    },
    followups: [
      "What symptoms would you see if leader election kept flapping?",
      "Can a split-brain happen with Lease-based election?"
    ]
  },
  {
    id: "k8s-static-pods",
    cat: "Architecture and internals",
    level: "E",
    q: "What are static pods and how does kubeadm use them?",
    a: [
      "Static pods are defined by manifest files on a node (by default /etc/kubernetes/manifests, configured via staticPodPath in the kubelet config) and are managed directly by that kubelet, not by the API server or a controller. The kubelet creates a read-only mirror pod in the API so you can see them with kubectl, but deleting the mirror pod does nothing; you change or remove the file.",
      "kubeadm runs the control plane this way: etcd, kube-apiserver, kube-controller-manager and kube-scheduler are static pods. That solves the bootstrap problem, since the API server cannot schedule itself. Upgrades and certificate renewals work by rewriting or restarting those manifests.",
      "Gotchas: static pods cannot reference ConfigMaps, Secrets or ServiceAccounts through the API in the usual way, editing a manifest with a typo silently stops the component (check kubelet logs and crictl), and backup copies such as etcd.yaml.bak left in the manifests directory are loaded by the kubelet as extra static pods."
    ],
    followups: [
      "How would you debug a control plane static pod that will not start?",
      "Why can't a static pod use a ServiceAccount token?"
    ]
  },

  // ===================== Workloads and scheduling =====================
  {
    id: "k8s-workload-controllers",
    cat: "Workloads and scheduling",
    level: "E",
    q: "When do you use a Deployment, StatefulSet, DaemonSet, Job or CronJob?",
    a: [
      "Deployment is for stateless, interchangeable replicas: it manages ReplicaSets, gives rolling updates and rollbacks, and pods get random names. StatefulSet is for workloads that need stable identity: ordinal names (db-0, db-1), a stable DNS name through a headless Service, a dedicated PVC per replica from volumeClaimTemplates, and ordered or parallel rollout. Databases, Kafka and ZooKeeper-style systems fit here, usually managed by an operator.",
      "DaemonSet runs one pod per eligible node, which is what log shippers, node exporters, CNI agents and CSI node plugins need. Job runs pods to completion with retries (backoffLimit, podFailurePolicy, completions and parallelism, indexed mode for sharded work), and CronJob creates Jobs on a schedule with concurrencyPolicy, startingDeadlineSeconds, history limits and an optional timeZone.",
      "A senior nuance: StatefulSet does not make an application highly available or replicate data; it only gives identity and storage. Replication is the app's job. And for CronJobs I always set concurrencyPolicy Forbid or Replace for non-idempotent work, plus activeDeadlineSeconds, so a stuck run does not pile up."
    ],
    followups: [
      "Why would you not run a production database as a plain Deployment with a PVC?",
      "What does podManagementPolicy Parallel change?"
    ]
  },
  {
    id: "k8s-rolling-update-surge",
    cat: "Workloads and scheduling",
    level: "M",
    q: "How do maxSurge and maxUnavailable work in a rolling update, and how do you pick values?",
    a: [
      "maxSurge is how many pods above the desired replica count may exist during the rollout; maxUnavailable is how many below desired may be unavailable. Both accept absolute numbers or percentages (surge rounds up, unavailable rounds down) and default to 25 percent. The controller scales the new ReplicaSet up and the old one down while staying within those bounds, counting only Ready pods (after minReadySeconds) as available.",
      "maxSurge 1 and maxUnavailable 0 is the safest choice for small services: capacity never drops, at the cost of needing room for an extra pod and a slower rollout. For large stateless fleets a higher surge such as 25 percent speeds things up. maxUnavailable greater than zero is useful when the cluster has no spare capacity or pods hold scarce resources like GPUs.",
      "Related settings: progressDeadlineSeconds marks a rollout as failed if it makes no progress (it does not roll back automatically), minReadySeconds guards against pods that pass readiness and then crash, and revisionHistoryLimit controls how many old ReplicaSets remain for kubectl rollout undo. For canaries or automated analysis I use Argo Rollouts or Flagger rather than stretching the built-in strategy."
    ],
    code: {
      lang: "yaml",
      src: [
        "spec:",
        "  replicas: 6",
        "  minReadySeconds: 10",
        "  progressDeadlineSeconds: 600",
        "  strategy:",
        "    type: RollingUpdate",
        "    rollingUpdate:",
        "      maxSurge: 1",
        "      maxUnavailable: 0"
      ]
    },
    followups: [
      "Why might a rollout with maxUnavailable 0 never finish?",
      "How do you do a canary release without a service mesh?"
    ]
  },
  {
    id: "k8s-requests-limits-qos",
    cat: "Workloads and scheduling",
    level: "M",
    q: "Explain requests, limits and QoS classes, and how you set them in practice.",
    a: [
      "Requests are what the scheduler reserves and what CPU shares are based on; limits are enforced by the kernel via cgroups. Exceeding a CPU limit causes throttling; exceeding a memory limit gets the container OOM-killed. A pod is Guaranteed when every container has requests equal to limits for both CPU and memory, Burstable when at least one request or limit is set otherwise, and BestEffort when nothing is set. Under node memory pressure the kubelet evicts BestEffort first, then Burstable pods using the most memory above their requests, and Guaranteed last.",
      "My defaults: always set memory requests and a memory limit (often equal, since memory is not compressible and overcommit leads to OOM kills or evictions), set CPU requests from observed usage, and be cautious with CPU limits because CFS throttling can hurt latency even when the node has idle CPU. Many teams drop CPU limits for latency-sensitive services and rely on requests for fairness, while keeping limits in multi-tenant namespaces.",
      "To right-size I use real data: container_cpu_usage and memory working set percentiles from Prometheus, VPA in recommendation mode, or a tool like Goldilocks. LimitRanges set namespace defaults so nobody ships BestEffort pods by accident, and ResourceQuotas cap the namespace total. In-place pod resize, beta and on by default since 1.33 and stable in 1.35, now lets you change CPU and memory of a running pod via the resize subresource without recreating it, subject to the container's resizePolicy."
    ],
    followups: [
      "Why can a container be CPU-throttled when the node is mostly idle?",
      "How does the JVM or Go runtime interact with container memory limits?"
    ]
  },
  {
    id: "k8s-affinity-taints-spread",
    cat: "Workloads and scheduling",
    level: "M",
    q: "Compare node affinity, taints and tolerations, pod anti-affinity and topology spread constraints. When do you use each?",
    a: [
      "Node affinity (and the simpler nodeSelector) attracts a pod to nodes with certain labels, required or preferred. Taints repel: a tainted node accepts only pods that tolerate the taint, so taints are how you dedicate nodes (GPU, system, a specific tenant). A toleration only permits scheduling; it does not attract, so dedicated pools usually need both a taint and a matching node affinity.",
      "Pod affinity and anti-affinity place pods relative to other pods, keyed on a topologyKey like kubernetes.io/hostname or topology.kubernetes.io/zone. Required anti-affinity per host is a blunt tool: with more replicas than nodes, extra pods stay Pending, and it is expensive for the scheduler in large clusters.",
      "Topology spread constraints are usually the better way to spread replicas: maxSkew says how uneven the distribution may be across zones or nodes, whenUnsatisfiable chooses between DoNotSchedule and ScheduleAnyway, and matchLabelKeys with pod-template-hash keeps spreading correct during rolling updates. A common pattern is a hard zone spread plus a soft hostname spread. Remember the scheduler only enforces this at scheduling time; it does not rebalance later, so the descheduler is needed if things drift."
    ],
    code: {
      lang: "yaml",
      src: [
        "topologySpreadConstraints:",
        "  - maxSkew: 1",
        "    topologyKey: topology.kubernetes.io/zone",
        "    whenUnsatisfiable: DoNotSchedule",
        "    labelSelector: { matchLabels: { app: api } }",
        "    matchLabelKeys: [pod-template-hash]",
        "  - maxSkew: 1",
        "    topologyKey: kubernetes.io/hostname",
        "    whenUnsatisfiable: ScheduleAnyway",
        "    labelSelector: { matchLabels: { app: api } }"
      ]
    },
    followups: [
      "What is the difference between NoSchedule, PreferNoSchedule and NoExecute?",
      "How do topology spread constraints interact with the cluster autoscaler?"
    ]
  },
  {
    id: "k8s-priority-preemption",
    cat: "Workloads and scheduling",
    level: "H",
    q: "How do PriorityClasses and preemption work, and what are the risks?",
    a: [
      "A PriorityClass assigns an integer priority to pods. Pending pods are ordered by priority in the scheduling queue, and if a high-priority pod cannot fit anywhere the scheduler looks for a node where evicting lower-priority pods would make room, then gracefully terminates those victims and nominates the node for the preemptor. Built-in classes system-cluster-critical and system-node-critical exist for core components like CoreDNS and CNI agents.",
      "Preemption tries to respect PDBs but will violate them if there is no other option, so it is not a guarantee. Victims get their normal grace period, so the high-priority pod waits for them to terminate. preemptionPolicy Never on a class gives queue priority without the right to evict others, which is useful for important batch work.",
      "Risks: if teams can create high-priority classes freely, everyone marks their app as critical and priority becomes meaningless, or a runaway high-priority Deployment can evict half the cluster. I restrict PriorityClass usage per namespace with ResourceQuota scoped by priority class or an admission policy, keep a small number of well-defined tiers, and use low-priority placeholder pods to hold headroom so the autoscaler adds nodes before real workloads need them."
    ],
    followups: [
      "How do overprovisioning placeholder pods work with the cluster autoscaler?",
      "Can preemption happen across nodes to satisfy pod affinity?"
    ]
  },
  {
    id: "k8s-init-sidecar-containers",
    cat: "Workloads and scheduling",
    level: "M",
    q: "What are init containers and native sidecar containers, and what problem did native sidecars solve?",
    a: [
      "Init containers run to completion, one after another, before app containers start. They are good for waiting on dependencies, running migrations, fetching config or fixing permissions on a volume. If one fails, the kubelet restarts it according to the pod's restartPolicy, and the pod stays in Init state.",
      "Before native sidecars, helpers like proxies or log shippers were just extra regular containers. That caused real problems: no guaranteed start order (the app could start before the proxy), Jobs never completed because the sidecar kept running, and on shutdown the sidecar could exit before the app finished draining.",
      "Native sidecars, stable since 1.33, are declared as init containers with restartPolicy: Always. They start in order before the main containers, the next init container does not wait for them to complete (only for them to start, and for a startup probe if one is set), they keep running and are restarted if they die, they do not block Job completion, and they are terminated after the main containers on shutdown. Service meshes and log agents should use this pattern on current clusters."
    ],
    code: {
      lang: "yaml",
      src: [
        "spec:",
        "  initContainers:",
        "    - name: migrate",
        "      image: registry.example.com/app-migrate:1.8.0",
        "    - name: log-shipper          # native sidecar",
        "      image: fluent/fluent-bit:3.2",
        "      restartPolicy: Always",
        "  containers:",
        "    - name: app",
        "      image: registry.example.com/app:1.8.0"
      ]
    },
    followups: [
      "How are resource requests calculated for a pod with init and sidecar containers?",
      "How would a sidecar make a Job hang on an older cluster?"
    ]
  },
  {
    id: "k8s-probes-pitfalls",
    cat: "Workloads and scheduling",
    level: "M",
    q: "Explain startup, readiness and liveness probes and the common mistakes teams make with them.",
    a: [
      "Readiness decides whether a pod receives traffic: failing it removes the pod from Service endpoints but does not restart it. Liveness decides whether the container is wedged: failing it restarts the container. Startup probes protect slow-starting apps: while a startup probe is defined and not yet successful, liveness and readiness are not run, so you can allow a long boot (failureThreshold times periodSeconds) without making liveness lax forever.",
      "Common mistakes: using the same endpoint for liveness and readiness; liveness checks that call downstream dependencies, so a database blip restarts every pod in the fleet at once and turns a partial outage into a full one; aggressive timeouts (the default timeoutSeconds is 1) that fail under GC pauses or CPU throttling; and no startup probe on slow JVM apps, leading to restart loops that look like CrashLoopBackOff.",
      "My rules: liveness checks only the process itself and is conservative; readiness can include critical dependencies but think about cascade effects; add a startup probe for anything that takes more than a few seconds to boot; and handle SIGTERM by failing readiness first and draining. Readiness also matters for rollouts and PDBs, since unready pods count as unavailable."
    ],
    followups: [
      "Should a readiness probe check the database?",
      "What happens to traffic when all pods fail readiness at once?"
    ]
  },
  {
    id: "k8s-autoscaling-options",
    cat: "Workloads and scheduling",
    level: "H",
    q: "Compare HPA, VPA, KEDA, Cluster Autoscaler and Karpenter. How do they fit together?",
    a: [
      "HPA scales replica counts on metrics: CPU or memory utilisation relative to requests (so requests must be set), custom metrics via a metrics adapter, or external metrics. It has stabilisation windows and scaling policies via the behavior field to avoid flapping. VPA recommends or sets requests and limits per container; in its classic modes it applies changes by evicting pods, and newer VPA versions can use in-place resize. Running HPA and VPA on the same CPU or memory metric fights, so I either use VPA in recommendation mode or HPA on custom metrics.",
      "KEDA is event-driven autoscaling: scalers for queues, streams, Prometheus queries, cron and so on. It manages an HPA under the hood and adds scale-to-zero, which plain HPA does not do. It is my choice for consumers driven by queue depth.",
      "Node autoscalers add capacity when pods are Pending because they do not fit. Cluster Autoscaler works with predefined node groups (ASGs, managed node pools) and scales them up and down, respecting PDBs and annotations like safe-to-evict. Karpenter, common on AWS and also available for Azure, provisions nodes directly from pending pod requirements, picking instance types and capacity type on the fly, and consolidates by replacing or removing under-used nodes, with disruption budgets to control churn.",
      "Together: HPA or KEDA scales pods, pods go Pending, the node autoscaler adds nodes. Gotchas are scale-up latency (node boot plus image pull), so keep headroom or overprovisioning pods; consolidation disrupting pods that lack PDBs; and wrong requests, which make every autoscaler make wrong decisions."
    ],
    followups: [
      "Why can HPA not scale to zero and how does KEDA do it?",
      "How do you stop Karpenter consolidation from disrupting a sensitive workload?",
      "What metrics would you use to scale a queue consumer?"
    ]
  },
  {
    id: "k8s-pdb-design",
    cat: "Workloads and scheduling",
    level: "E",
    q: "What is a PodDisruptionBudget, what does it protect against, and what does it not protect against?",
    a: [
      "A PDB limits voluntary disruptions for a set of pods selected by label: you specify minAvailable or maxUnavailable. Any eviction through the Eviction API (kubectl drain, cluster autoscaler or Karpenter scale-down, managed node upgrades) is refused if it would break the budget.",
      "It does not protect against involuntary disruptions such as node crashes, kernel panics, OOM kills or a zone outage, and it does not stop someone deleting pods or a Deployment directly, because a plain delete bypasses the Eviction API. A rolling update of the Deployment itself is governed by maxUnavailable, not the PDB.",
      "Good practice: maxUnavailable 1 for most replicated services, never a PDB that allows zero disruptions (it blocks node maintenance forever), and unhealthyPodEvictionPolicy AlwaysAllow so pods that are already failing cannot block drains."
    ],
    followups: [
      "What happens if you create a PDB with minAvailable equal to replicas?",
      "Does a PDB affect a Deployment rolling update?"
    ]
  },

  // ===================== Networking =====================
  {
    id: "k8s-network-model-cni",
    cat: "Networking",
    level: "E",
    q: "Describe the Kubernetes network model and the role of a CNI plugin.",
    a: [
      "The model has three rules: every pod gets its own IP, pods can reach every other pod on any node without NAT, and agents on a node can reach all pods on that node. Containers in the same pod share a network namespace, so they talk over localhost and must not clash on ports.",
      "Kubernetes does not implement this itself. The kubelet, via the container runtime, calls a CNI plugin when a pod sandbox is created; the plugin creates the interface, assigns an IP from its IPAM, and sets up routes. Implementations differ: overlays (VXLAN or Geneve) encapsulate traffic between nodes, routed modes use BGP or cloud routes, and cloud-native CNIs like the AWS VPC CNI or Azure CNI give pods real VPC IPs. Cilium and Calico can also use eBPF for the datapath, policy and service load balancing.",
      "Choice matters for IP planning (VPC CNIs can exhaust subnet IPs; prefix delegation or custom networking helps), NetworkPolicy support (not every CNI enforces it), MTU (overlays reduce it and mismatches cause weird timeouts on large packets), and observability."
    ],
    followups: [
      "Why might a VPC-native CNI run out of IPs, and how do you fix it?",
      "What symptoms does an MTU mismatch cause?"
    ]
  },
  {
    id: "k8s-service-types-kube-proxy",
    cat: "Networking",
    level: "M",
    q: "Explain Service types and how kube-proxy or an eBPF datapath actually implements them.",
    a: [
      "ClusterIP gives a stable virtual IP inside the cluster. NodePort additionally opens a port on every node, and LoadBalancer additionally asks a cloud controller or something like MetalLB to provision an external load balancer pointing at the nodes or directly at pods. ExternalName is just a DNS CNAME with no proxying. A headless Service (clusterIP None) has no VIP and DNS returns pod IPs directly.",
      "The virtual IP is not bound to any interface. The EndpointSlice controller tracks Ready pod IPs that match the selector, and kube-proxy on every node programs rules that translate the ClusterIP to one of those backends. In iptables mode that is a chain of rules with random probability per backend; rule count grows with services times endpoints and updates get slow at scale. IPVS mode uses kernel hash tables and supports more balancing algorithms. The nftables mode, stable since 1.33, is the modern replacement for iptables with much better update performance.",
      "eBPF datapaths such as Cilium's kube-proxy replacement do the translation at the socket or TC layer using BPF maps, avoiding long rule chains and giving better performance and visibility. Whatever the implementation, the balancing is per connection, not per request, which is why long-lived gRPC or HTTP/2 connections stick to one backend and need client-side or L7 load balancing."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get svc api -o wide",
        "kubectl get endpointslices -l kubernetes.io/service-name=api",
        "# on a node in iptables mode",
        "sudo iptables-save | grep -i 'default/api'",
        "# in nftables mode",
        "sudo nft list table ip kube-proxy | head -50"
      ]
    },
    followups: [
      "Why do gRPC clients often send all traffic to one pod?",
      "What changes when you switch kube-proxy from iptables to nftables?"
    ]
  },
  {
    id: "k8s-dns-ndots",
    cat: "Networking",
    level: "M",
    q: "How does DNS resolution work inside a pod, and what is the ndots problem?",
    a: [
      "With the default dnsPolicy ClusterFirst, the kubelet writes a resolv.conf pointing at the cluster DNS Service (CoreDNS), with search domains for the pod's namespace, svc.cluster.local and cluster.local, and options ndots:5. Services resolve as name.namespace.svc.cluster.local, and pods in the same namespace can use just the service name.",
      "ndots:5 means any name with fewer than five dots is first tried with every search domain appended. So a lookup for api.example.com becomes several queries (api.example.com.myns.svc.cluster.local, then .svc.cluster.local, then .cluster.local, possibly cloud search domains) before the real name, each for both A and AAAA. External-heavy apps generate many times more DNS traffic than needed, which loads CoreDNS and increases latency.",
      "Fixes: use fully qualified names with a trailing dot for external hosts, lower ndots via dnsConfig in the pod spec (ndots 2 is a common choice), deploy NodeLocal DNSCache to cache on each node and reduce conntrack issues, scale CoreDNS with load, and enable caching in the Corefile. Changing ndots means short names with dots (like svc.namespace) need to be written fully, so test before rolling it out broadly."
    ],
    code: {
      lang: "yaml",
      src: [
        "spec:",
        "  dnsConfig:",
        "    options:",
        "      - name: ndots",
        "        value: \"2\""
      ]
    },
    followups: [
      "What does NodeLocal DNSCache change in the request path?",
      "How would you prove DNS is the cause of latency?"
    ]
  },
  {
    id: "k8s-ingress-vs-gateway-api",
    cat: "Networking",
    level: "M",
    q: "Compare Ingress with Gateway API. Which would you choose for a new cluster?",
    a: [
      "Ingress is a single resource for HTTP host and path routing with TLS. Anything beyond that (rewrites, header matching, canary weights, timeouts) lives in controller-specific annotations, so configurations are not portable and one object mixes infrastructure and application concerns. The Ingress API is frozen: still supported, but not getting new features.",
      "Gateway API, whose core resources reached GA in late 2023 and which is installed as CRDs, splits responsibilities by role: GatewayClass (the implementation, owned by the platform provider), Gateway (listeners, ports, TLS, owned by the cluster operator) and Routes such as HTTPRoute and GRPCRoute (owned by app teams), with ReferenceGrant controlling cross-namespace references. Header matching, traffic splitting by weight, redirects and request mirroring are first-class fields, and the same API is used by mesh implementations for east-west traffic.",
      "For a new cluster I would choose Gateway API with a conformant implementation (Envoy Gateway, Cilium, Istio, NGINX Gateway Fabric, or the cloud provider's controller). It is also timely: the community ingress-nginx project announced its retirement with maintenance ending in early 2026, so many teams are migrating anyway. Migration tooling such as ingress2gateway helps convert existing Ingress objects, but annotation-driven behaviour needs manual mapping and testing."
    ],
    code: {
      lang: "yaml",
      src: [
        "apiVersion: gateway.networking.k8s.io/v1",
        "kind: HTTPRoute",
        "metadata: { name: shop, namespace: shop }",
        "spec:",
        "  parentRefs: [{ name: public-gw, namespace: infra }]",
        "  hostnames: [shop.example.com]",
        "  rules:",
        "    - matches: [{ path: { type: PathPrefix, value: /api } }]",
        "      backendRefs:",
        "        - { name: api-v1, port: 8080, weight: 90 }",
        "        - { name: api-v2, port: 8080, weight: 10 }"
      ]
    },
    followups: [
      "How does a route in one namespace attach to a Gateway in another?",
      "How would you migrate 300 Ingress objects with custom annotations?"
    ]
  },
  {
    id: "k8s-networkpolicy-default-deny",
    cat: "Networking",
    level: "M",
    q: "How do NetworkPolicies work, and how would you roll out default deny without breaking things?",
    a: [
      "By default every pod can talk to every pod. Once any NetworkPolicy selects a pod for a direction (ingress or egress), that pod is isolated in that direction and only traffic allowed by some policy gets through. Policies are additive allow-lists; there is no deny rule in the core API. Enforcement depends on the CNI, so a policy on a CNI that does not support it silently does nothing.",
      "Default deny is a policy with an empty podSelector and policyTypes Ingress and Egress in each namespace. The classic breakage when adding egress deny is DNS: pods can no longer reach CoreDNS in kube-system on port 53 UDP and TCP, so everything fails with name resolution errors. Also remember access to the API server for controllers, to metrics endpoints for Prometheus, and to external dependencies.",
      "My rollout: observe real flows first with the CNI's flow visibility (Hubble for Cilium, Calico flow logs), write allow policies per app, apply default deny ingress first, then egress with explicit DNS allowance, namespace by namespace, ideally with an audit or log mode where the CNI supports it. Cluster-wide guardrails that tenants cannot override are better handled with CNI-specific cluster policies or the AdminNetworkPolicy work from SIG Network, where supported."
    ],
    code: {
      lang: "yaml",
      src: [
        "apiVersion: networking.k8s.io/v1",
        "kind: NetworkPolicy",
        "metadata: { name: default-deny, namespace: shop }",
        "spec:",
        "  podSelector: {}",
        "  policyTypes: [Ingress, Egress]",
        "  egress:",
        "    - to:",
        "        - namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: kube-system } }",
        "          podSelector: { matchLabels: { k8s-app: kube-dns } }",
        "      ports: [{ protocol: UDP, port: 53 }, { protocol: TCP, port: 53 }]"
      ]
    },
    followups: [
      "Why are NetworkPolicies based on labels rather than IPs?",
      "How would you restrict egress to a specific external domain?"
    ]
  },
  {
    id: "k8s-headless-service",
    cat: "Networking",
    level: "E",
    q: "What is a headless Service and when do you need one?",
    a: [
      "A headless Service sets clusterIP: None. There is no virtual IP and no kube-proxy load balancing; DNS queries for the Service return the IPs of the Ready backing pods directly, and with a StatefulSet each pod also gets its own stable DNS record like db-0.db.myns.svc.cluster.local.",
      "You need one for StatefulSets (the serviceName field must point at a headless Service), for clustered systems where members must address specific peers, and for clients that do their own load balancing, such as gRPC clients using DNS resolution to spread connections across pods.",
      "Gotchas: clients that cache DNS for a long time keep hitting old pod IPs after rescheduling, and publishNotReadyAddresses can be needed for peer discovery during bootstrap when pods are not Ready yet."
    ],
    followups: [
      "How does a gRPC client use a headless Service for load balancing?",
      "What does publishNotReadyAddresses do?"
    ]
  },
  {
    id: "k8s-service-no-endpoints",
    cat: "Networking",
    level: "M",
    q: "A Service is not reachable from other pods. How do you debug it step by step?",
    a: [
      "First check the Service has endpoints: kubectl get endpointslices for that service. If it is empty, the cause is almost always the selector not matching pod labels (typos, a label changed in a new version), or the pods exist but are not Ready because readiness probes fail. Compare kubectl get svc -o yaml selector with kubectl get pods --show-labels.",
      "If endpoints exist, check ports: the Service port maps to targetPort, which must be the port the container actually listens on (or a named port that exists). A frequent bug is an app listening on 127.0.0.1 instead of 0.0.0.0, which works with exec but not over the network. Then test from a debug pod: curl the pod IP directly, then the ClusterIP, then the DNS name. This splits the problem into app, Service datapath and DNS.",
      "If the pod IP works but the ClusterIP does not, look at kube-proxy or the eBPF agent on the node (logs, rule sync errors). If nothing works from one namespace, check NetworkPolicies. If only DNS fails, move to CoreDNS debugging."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get svc api -o jsonpath='{.spec.selector}{\"  \"}{.spec.ports}'",
        "kubectl get endpointslices -l kubernetes.io/service-name=api -o wide",
        "kubectl get pods -l app=api -o wide --show-labels",
        "kubectl run tmp --rm -it --image=nicolaka/netshoot -- bash",
        "#   curl -sv http://10.244.3.17:8080/healthz      (pod IP)",
        "#   curl -sv http://api.shop.svc.cluster.local:80/healthz",
        "kubectl get networkpolicy -n shop"
      ]
    },
    followups: [
      "Why would endpoints exist but connections still time out?",
      "How do you debug when the pod image has no shell or curl?"
    ]
  },
  {
    id: "k8s-external-traffic-policy",
    cat: "Networking",
    level: "H",
    q: "What does externalTrafficPolicy do, and how do you preserve client source IPs?",
    a: [
      "With externalTrafficPolicy Cluster (the default) for NodePort and LoadBalancer Services, any node accepts traffic and may forward it to a pod on another node. To make the return path work, the node SNATs the packet, so the pod sees a node IP instead of the client IP. Load is evenly spread but you pay an extra hop and lose source IP.",
      "With Local, nodes only forward to pods on themselves and do not SNAT, so the client IP is preserved. Nodes without a local pod fail the health check port the Service exposes (healthCheckNodePort) so the cloud load balancer stops sending to them. The trade-off is potential imbalance: a node with one pod and a node with five receive the same share of traffic, and during rollouts there can be brief drops while the load balancer health checks catch up.",
      "Alternatives: cloud load balancers that target pod IPs directly (for example the AWS Load Balancer Controller in IP target mode) avoid the double hop and preserve IP; L7 proxies add X-Forwarded-For; and PROXY protocol works for TCP. internalTrafficPolicy Local is the related setting for in-cluster traffic, typically used to reach a node-local agent."
    ],
    followups: [
      "Why might Local cause uneven load and how do you mitigate it?",
      "How do you preserve source IP through an L4 load balancer to a TCP app?"
    ]
  },

  // ===================== Storage =====================
  {
    id: "k8s-pv-pvc-storageclass",
    cat: "Storage",
    level: "E",
    q: "Explain PersistentVolumes, PersistentVolumeClaims and StorageClasses, and how dynamic provisioning works.",
    a: [
      "A PVC is a namespaced request for storage (size, access mode, class). A PV is the cluster-scoped object representing an actual piece of storage. A StorageClass describes how to create PVs: which CSI provisioner, parameters like disk type and IOPS, reclaimPolicy, volumeBindingMode and whether expansion is allowed.",
      "With dynamic provisioning, a PVC naming a StorageClass (or using the default class) triggers the CSI external-provisioner to create a disk and a PV, which is then bound one-to-one to the claim. When a pod uses the claim, the attach/detach controller and the CSI node plugin attach and mount the volume on the node.",
      "reclaimPolicy matters: Delete (the usual default for dynamic classes) destroys the disk when the PVC is deleted, Retain keeps it and the PV goes Released and must be cleaned up or rebound manually. For important data I use Retain or at least snapshots, because deleting a namespace deletes its PVCs and therefore the disks."
    ],
    followups: [
      "How do you reattach a Retained PV to a new PVC?",
      "What happens if there is no default StorageClass?"
    ]
  },
  {
    id: "k8s-access-modes",
    cat: "Storage",
    level: "E",
    q: "What are the volume access modes and what mistakes do people make with them?",
    a: [
      "ReadWriteOnce means the volume can be mounted read-write by a single node (multiple pods on that node can still share it). ReadOnlyMany allows many nodes read-only, ReadWriteMany allows many nodes read-write, and ReadWriteOncePod restricts it to a single pod in the whole cluster.",
      "Block storage like EBS, Persistent Disk or Azure Disk is typically RWO only. RWX needs a shared filesystem such as EFS, Filestore, Azure Files, NFS or CephFS, with very different performance and consistency characteristics.",
      "Common mistakes: assuming RWO prevents two pods writing at once (it does not if both land on the same node; use ReadWriteOncePod for that), scaling a Deployment with an RWO PVC beyond one replica and getting Multi-Attach errors when pods land on different nodes, and running a database on NFS-style RWX storage because it was convenient."
    ],
    followups: [
      "Why does a rolling update of a Deployment with an RWO volume sometimes hang?",
      "When would you genuinely need RWX?"
    ]
  },
  {
    id: "k8s-wait-for-first-consumer",
    cat: "Storage",
    level: "M",
    q: "What does volumeBindingMode WaitForFirstConsumer do and why does it matter in multi-zone clusters?",
    a: [
      "With Immediate binding, the volume is provisioned as soon as the PVC is created, before any pod is scheduled. In a multi-zone cluster the disk may be created in zone a, and then the pod has to run in zone a; if that zone has no capacity, or the pod's affinity or spread constraints prefer another zone, the pod stays Pending with a volume node affinity conflict.",
      "WaitForFirstConsumer delays provisioning until a pod using the claim is scheduled. The scheduler takes volume topology into account, picks a node, and the provisioner creates the disk in that node's zone. This is the right default for zonal block storage, and most cloud CSI StorageClasses use it.",
      "Caveats: once bound, a zonal volume pins the pod to that zone forever, so a zone outage takes the replica with it; for HA you rely on app-level replication across zones (one StatefulSet replica per zone) rather than moving disks. Also, a PVC in WaitForFirstConsumer shows Pending until a pod uses it, which confuses people who think provisioning is broken."
    ],
    followups: [
      "How would you move a StatefulSet replica's data to another zone?",
      "What is allowedTopologies on a StorageClass?"
    ]
  },
  {
    id: "k8s-statefulset-volumeclaimtemplates",
    cat: "Storage",
    level: "M",
    q: "How do StatefulSet volumeClaimTemplates behave on scale down, deletion and updates?",
    a: [
      "Each replica gets its own PVC named from the template, the StatefulSet name and the ordinal (data-db-0, data-db-1). If pod db-1 is rescheduled, it reattaches to the same PVC, which is what gives stable storage identity.",
      "Historically PVCs were never deleted when you scaled down or deleted the StatefulSet, which protects data but leaks disks. persistentVolumeClaimRetentionPolicy (whenDeleted and whenScaled, each Retain or Delete) now lets you choose; Retain remains the default and is what I keep for databases.",
      "volumeClaimTemplates are effectively immutable on an existing StatefulSet, so you cannot just edit the size there. To grow volumes you expand each PVC directly (if the class allows expansion), then recreate the StatefulSet object with --cascade=orphan and the new template so future replicas match, leaving pods running throughout."
    ],
    code: {
      lang: "bash",
      src: [
        "# grow every replica's PVC, then update the template without touching pods",
        "for i in 0 1 2; do kubectl patch pvc data-db-$i -p '{\"spec\":{\"resources\":{\"requests\":{\"storage\":\"200Gi\"}}}}'; done",
        "kubectl delete statefulset db --cascade=orphan",
        "kubectl apply -f db-statefulset.yaml   # template now says 200Gi"
      ]
    },
    followups: [
      "Why does Kubernetes retain StatefulSet PVCs by default?",
      "How would you migrate a StatefulSet to a new StorageClass?"
    ]
  },
  {
    id: "k8s-backup-stateful-velero",
    cat: "Storage",
    level: "H",
    q: "How do you back up and restore stateful workloads on Kubernetes?",
    a: [
      "There are two layers: Kubernetes objects and the data in volumes. Velero handles both. It backs up API objects to object storage and, for volumes, either takes CSI snapshots through VolumeSnapshot and VolumeSnapshotClass or copies file data with its node agent (Kopia-based) for storage without snapshot support or when you need data off the cloud provider. Restores can target a different namespace or a different cluster, which also makes Velero useful for migrations.",
      "Crash-consistent snapshots are not the same as application-consistent backups. For databases I add pre and post backup hooks to flush or freeze (for example fsfreeze or a database-specific command), or better, use the database's native tooling: operators like CloudNativePG or the cloud's managed backup with point-in-time recovery. Volume snapshots alone cannot give you PITR.",
      "Operationally: snapshots usually live in the same cloud region and account, so for DR I copy them or the backups elsewhere; I set retention per schedule; I encrypt the backup bucket and lock it against deletion; and I run regular restore tests into a scratch namespace or cluster, because a backup that has never been restored is a hope, not a backup."
    ],
    code: {
      lang: "bash",
      src: [
        "velero schedule create shop-daily --schedule '0 2 * * *' --include-namespaces shop --snapshot-volumes --ttl 720h",
        "velero backup describe shop-daily-20261214020000 --details",
        "velero restore create --from-backup shop-daily-20261214020000 --namespace-mappings shop:shop-restore-test"
      ]
    },
    followups: [
      "What is the difference between a crash-consistent and application-consistent backup?",
      "How would you restore a single table rather than the whole volume?"
    ]
  },
  {
    id: "k8s-resize-pvc",
    cat: "Storage",
    level: "M",
    q: "A PVC is running out of space. How do you resize it, and what can go wrong?",
    a: [
      "If the StorageClass has allowVolumeExpansion true and the CSI driver supports expansion, you edit the PVC's spec.resources.requests.storage to a larger value. The external-resizer grows the backing disk, and the kubelet grows the filesystem, usually online while the pod is running on current drivers. Watch the PVC conditions and events; capacity in status updates when the filesystem resize finishes.",
      "You cannot shrink a PVC. Cloud providers can also rate-limit modifications (for example EBS allows one modification per volume within a cooldown of several hours), so plan big jumps rather than many small ones. If the class does not allow expansion, the path is to create a new larger PVC and copy data, or migrate via snapshot and restore into a bigger volume.",
      "Before resizing I check what is filling the disk; often it is logs, WAL or temp files that should be rotated. And I add alerting on kubelet_volume_stats_available_bytes so it does not become a 3 AM surprise."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get sc gp3 -o jsonpath='{.allowVolumeExpansion}'",
        "kubectl patch pvc data-db-0 -p '{\"spec\":{\"resources\":{\"requests\":{\"storage\":\"300Gi\"}}}}'",
        "kubectl describe pvc data-db-0 | sed -n '/Conditions/,$p'",
        "kubectl exec db-0 -- df -h /var/lib/postgresql/data"
      ]
    },
    followups: [
      "How would you shrink a volume if you really had to?",
      "Which metric would you alert on for disk usage of PVCs?"
    ]
  },

  // ===================== Security and RBAC =====================
  {
    id: "k8s-rbac-least-privilege",
    cat: "Security and RBAC",
    level: "M",
    q: "Explain Roles, ClusterRoles and bindings, and how you enforce least privilege.",
    a: [
      "A Role grants verbs on resources within one namespace; a ClusterRole is cluster-scoped and can grant access to cluster-scoped resources or be reused across namespaces. A RoleBinding grants a Role or ClusterRole to subjects (users, groups, ServiceAccounts) within its namespace; a ClusterRoleBinding grants a ClusterRole across the whole cluster. RBAC is purely additive: there are no deny rules.",
      "Least privilege in practice: bind reusable ClusterRoles through namespaced RoleBindings rather than ClusterRoleBindings; avoid wildcards on verbs and resources; bind groups from the identity provider rather than individual users; and treat some permissions as equivalent to cluster-admin: create pods in a namespace (you can mount any Secret or ServiceAccount there), get or list Secrets, escalate, bind and impersonate verbs, and write access to webhooks, RBAC objects or nodes/proxy.",
      "To audit I use kubectl auth can-i --list --as, tools like rbac-tool or rakkess, and I review ClusterRoleBindings to cluster-admin regularly. Default ServiceAccounts should get no extra permissions, and automountServiceAccountToken false for pods that do not need the API."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl auth can-i --list --as=system:serviceaccount:shop:api -n shop",
        "kubectl auth can-i create pods --as=jane@example.com -n prod",
        "kubectl get clusterrolebindings -o wide | grep cluster-admin"
      ]
    },
    followups: [
      "Why is list on Secrets effectively the same as get?",
      "How does ClusterRole aggregation work?"
    ]
  },
  {
    id: "k8s-serviceaccount-workload-identity",
    cat: "Security and RBAC",
    level: "M",
    q: "How do ServiceAccount tokens work today, and how do pods get cloud credentials without static keys?",
    a: [
      "Since 1.24 Kubernetes no longer auto-creates long-lived token Secrets for ServiceAccounts. Pods get a projected, bound token via the TokenRequest API: it is short-lived (rotated automatically by the kubelet), audience-scoped, and bound to the pod, so it becomes invalid when the pod is deleted. Legacy token Secrets can still be created manually but should be avoided and cleaned up.",
      "For cloud access the pattern is federation: the cluster acts as an OIDC issuer, and the cloud's IAM trusts tokens for specific ServiceAccounts. On AWS that is IRSA (IAM roles for service accounts, using the cluster OIDC provider and a role annotation) or the newer EKS Pod Identity (an agent and associations managed through the EKS API, no per-cluster OIDC trust policy edits). GKE has Workload Identity Federation for GKE, and AKS has Microsoft Entra Workload ID. The SDK exchanges the projected token for temporary cloud credentials.",
      "This removes static access keys from Secrets entirely. Gotchas: trust policies must pin both the namespace and ServiceAccount name, otherwise any SA in the cluster can assume the role; the node's own instance role should be locked down (on AWS, require IMDSv2 with a hop limit of 1) so pods cannot fall back to node credentials."
    ],
    followups: [
      "What is the difference between IRSA and EKS Pod Identity?",
      "Why does blocking the instance metadata endpoint matter?"
    ]
  },
  {
    id: "k8s-secrets-management",
    cat: "Security and RBAC",
    level: "M",
    q: "Are Kubernetes Secrets secure? How do you manage secrets properly?",
    a: [
      "Out of the box, Secrets are base64-encoded, which is encoding, not encryption. Anyone with get or list on Secrets in a namespace, or who can create a pod there and mount them, can read them, and unless configured they are stored in plain form in etcd and in etcd backups.",
      "Hardening: enable encryption at rest with an EncryptionConfiguration, ideally the KMS v2 provider backed by a cloud KMS or HSM so the key-encrypting key never sits on disk (managed services offer this as an option, for example envelope encryption on EKS or application-layer secrets encryption on GKE); then rewrite existing Secrets so they are actually re-encrypted. Lock RBAC down so very few subjects can read Secrets, and keep secrets out of Git in plain form.",
      "For the source of truth I use an external manager (AWS Secrets Manager, GCP Secret Manager, Azure Key Vault, Vault) and sync with External Secrets Operator, or mount directly with the Secrets Store CSI driver to avoid creating Kubernetes Secrets at all. For GitOps, Sealed Secrets or SOPS encrypt values in the repo. Also: prefer mounting as files over env vars (env vars leak into crash dumps and child processes), and plan rotation, since apps must reload changed files."
    ],
    code: {
      lang: "yaml",
      src: [
        "# /etc/kubernetes/enc/encryption-config.yaml (self-managed control plane)",
        "apiVersion: apiserver.config.k8s.io/v1",
        "kind: EncryptionConfiguration",
        "resources:",
        "  - resources: [secrets]",
        "    providers:",
        "      - kms:",
        "          apiVersion: v2",
        "          name: cloud-kms",
        "          endpoint: unix:///var/run/kms-plugin/socket.sock",
        "      - identity: {}   # allows reading data written before encryption was enabled"
      ]
    },
    followups: [
      "After enabling encryption at rest, how do you make sure existing Secrets are encrypted?",
      "External Secrets Operator or Secrets Store CSI driver: which and why?"
    ]
  },
  {
    id: "k8s-pod-security-admission",
    cat: "Security and RBAC",
    level: "E",
    q: "What is Pod Security Admission and how do you roll it out?",
    a: [
      "Pod Security Admission is the built-in replacement for PodSecurityPolicy (removed in 1.25). It enforces the Pod Security Standards at namespace level via labels. Privileged allows everything; Baseline blocks known privilege escalations such as privileged containers, host namespaces, hostPath and dangerous capabilities; Restricted additionally requires running as non-root, dropping all capabilities, disallowing privilege escalation and setting a seccomp profile.",
      "Each namespace can set three modes independently: enforce (reject pods), audit (record violations in audit logs) and warn (return warnings to the user). A safe rollout is to label namespaces with warn and audit at restricted first, fix workloads based on the warnings, then switch enforce from baseline to restricted.",
      "Limitations: it is coarse, namespace-wide and only covers pod security fields. Exemptions are configured on the API server, not per object. For finer policies such as allowed registries, required labels or image signatures you add Kyverno, Gatekeeper or ValidatingAdmissionPolicy. System namespaces running CNI or CSI agents usually need privileged."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl label ns shop pod-security.kubernetes.io/enforce=baseline pod-security.kubernetes.io/warn=restricted pod-security.kubernetes.io/audit=restricted --overwrite",
        "# dry run: which existing pods would violate restricted?",
        "kubectl label --dry-run=server --overwrite ns shop pod-security.kubernetes.io/enforce=restricted"
      ]
    },
    followups: [
      "Why does enforce only apply to new pods, and how do you find existing violators?",
      "What does a Deployment look like when its pods are rejected by PSA?"
    ]
  },
  {
    id: "k8s-security-context",
    cat: "Security and RBAC",
    level: "M",
    q: "What securityContext settings would you apply to a typical application container and why?",
    a: [
      "My baseline: runAsNonRoot true with an explicit non-zero runAsUser and runAsGroup, allowPrivilegeEscalation false (blocks setuid binaries from gaining privileges), capabilities drop ALL and add back only what is needed (for example NET_BIND_SERVICE, though binding to a high port is better), readOnlyRootFilesystem true, and seccompProfile RuntimeDefault. This passes the Restricted Pod Security Standard.",
      "readOnlyRootFilesystem is the one that breaks apps: they write to /tmp, caches or PID files. Fix it by mounting emptyDir volumes at those paths rather than giving up on the setting. fsGroup helps when the volume needs to be writable by the non-root user, though on large volumes the recursive ownership change can slow pod start; fsGroupChangePolicy OnRootMismatch reduces that.",
      "Never use privileged, hostPID, hostNetwork or hostPath for normal apps. These are container escape enablers. For untrusted code consider a sandboxed RuntimeClass such as gVisor, and user namespaces (hostUsers false) where the cluster supports them, so root in the container maps to an unprivileged user on the host."
    ],
    code: {
      lang: "yaml",
      src: [
        "securityContext:            # pod level",
        "  runAsNonRoot: true",
        "  runAsUser: 10001",
        "  fsGroup: 10001",
        "  seccompProfile: { type: RuntimeDefault }",
        "containers:",
        "  - name: app",
        "    securityContext:",
        "      allowPrivilegeEscalation: false",
        "      readOnlyRootFilesystem: true",
        "      capabilities: { drop: [ALL] }",
        "    volumeMounts: [{ name: tmp, mountPath: /tmp }]",
        "volumes: [{ name: tmp, emptyDir: {} }]"
      ]
    },
    followups: [
      "Why does runAsNonRoot fail for images that use a named user?",
      "What does seccomp RuntimeDefault actually block?"
    ]
  },
  {
    id: "k8s-image-signing-policy",
    cat: "Security and RBAC",
    level: "H",
    q: "How do you make sure only trusted, signed images run in the cluster?",
    a: [
      "Start with supply chain hygiene: build in CI, scan images (Trivy, Grype), generate an SBOM, and sign images with Sigstore cosign, either keyless (CI's OIDC identity recorded in a transparency log) or with a KMS-held key. Attach attestations for provenance (SLSA) and the scan results.",
      "Enforce at admission. Kyverno's image verification rules or Sigstore's policy-controller check signatures and attestations against the expected identity (for example a specific GitHub repository workflow) and can mutate tags to digests so what was verified is what runs. Gatekeeper with OPA covers general constraints like allowed registries, no latest tag, required labels; for signature checks it needs an external data provider. ValidatingAdmissionPolicy handles simple rules in-process without a webhook.",
      "Rollout and failure modes: begin in audit mode and fix violations; exclude kube-system and the policy engine's own namespace; run the policy engine highly available, because with failurePolicy Fail its outage blocks all pod creation; and pin to digests, since tags are mutable. Also note that admission only checks at creation time, so periodically rescan running images for new CVEs."
    ],
    code: {
      lang: "yaml",
      src: [
        "apiVersion: kyverno.io/v1",
        "kind: ClusterPolicy",
        "metadata: { name: verify-signed-images }",
        "spec:",
        "  validationFailureAction: Enforce",
        "  rules:",
        "    - name: cosign-keyless",
        "      match: { any: [{ resources: { kinds: [Pod] } }] }",
        "      verifyImages:",
        "        - imageReferences: [\"registry.example.com/*\"]",
        "          mutateDigest: true",
        "          attestors:",
        "            - entries:",
        "                - keyless:",
        "                    issuer: https://token.actions.githubusercontent.com",
        "                    subject: https://github.com/example/app/.github/workflows/release.yml@refs/heads/main"
      ]
    },
    followups: [
      "Kyverno or Gatekeeper: how would you choose?",
      "What happens to running pods when a policy changes?"
    ]
  },
  {
    id: "k8s-audit-logging",
    cat: "Security and RBAC",
    level: "M",
    q: "Someone deleted a production Deployment. How do you find out who did it?",
    a: [
      "The source of truth is API server audit logs. On self-managed clusters you need an audit policy file and a log or webhook backend configured on the API server; on EKS you enable the audit log type to CloudWatch, on GKE admin activity audit logs are on by default in Cloud Logging, and on AKS you send kube-audit diagnostics to Log Analytics. Without audit logging enabled beforehand, the answer may be unrecoverable.",
      "I search for verb delete on resource deployments with that name and namespace. The event shows user.username and groups (often a mapped IAM role or OIDC user), impersonatedUser if impersonation was used, sourceIPs, userAgent (kubectl, a CI tool, Argo CD, Helm), and timestamps. If the user is a ServiceAccount such as the GitOps controller, the next step is the Git history or the controller's sync logs, because the real actor was a commit or a prune.",
      "A good audit policy logs metadata for most requests, request and response bodies for sensitive writes, nothing for noisy reads like events and leases, and never bodies for Secrets. Logs should be shipped off-cluster to immutable storage with retention set by compliance needs."
    ],
    code: {
      lang: "bash",
      src: [
        "# self-managed: audit log written by kube-apiserver",
        "jq -c 'select(.verb==\"delete\" and .objectRef.resource==\"deployments\" and .objectRef.name==\"checkout\") | {ts:.requestReceivedTimestamp, user:.user.username, ua:.userAgent, ip:.sourceIPs}' /var/log/kubernetes/audit/audit.log"
      ]
    },
    followups: [
      "What would you put in an audit policy to keep volume manageable?",
      "How would you prevent this happening again?"
    ]
  },
  {
    id: "k8s-protect-apiserver-etcd",
    cat: "Security and RBAC",
    level: "H",
    q: "How do you protect the API server and etcd in a production cluster?",
    a: [
      "API server: keep the endpoint private or restrict it with authorised networks or IP allow lists, and reach it through VPN, bastion or private connectivity. Disable anonymous auth beyond health endpoints, use OIDC or cloud IAM for humans with short-lived credentials and MFA rather than shared client certificates (client certs cannot be revoked short of rotating the CA), keep RBAC tight, enable audit logging, and use API Priority and Fairness so a misbehaving client cannot starve others.",
      "etcd: it should only be reachable from the API servers, on a private network, with mutual TLS on both client and peer ports and its own CA. Anyone with etcd access effectively owns the cluster, including every Secret, so firewall ports 2379 and 2380, restrict filesystem access to the data directory and backups, encrypt Secrets at rest with KMS, and encrypt and access-control etcd snapshots as carefully as the cluster itself.",
      "Around them: limit who can SSH to control plane nodes, keep kubelets authenticated and authorised (anonymous auth off, Webhook authorisation mode) so the kubelet API is not an open door, protect admission webhooks since they see and can change every object, and patch the control plane promptly when CVEs are published. On managed services most of this is the provider's job, but endpoint exposure, IAM mappings, RBAC and audit logging are still yours."
    ],
    followups: [
      "Why are client certificates a poor choice for human users?",
      "What does API Priority and Fairness protect against?"
    ]
  },

  // ===================== Troubleshooting scenarios =====================
  {
    id: "k8s-crashloopbackoff",
    cat: "Troubleshooting scenarios",
    level: "E",
    q: "A pod is in CrashLoopBackOff. How do you diagnose it?",
    a: [
      "CrashLoopBackOff means the container starts, exits, and the kubelet restarts it with an exponentially increasing delay up to five minutes. It is a symptom, not a cause. I start with kubectl describe pod: the Last State section shows the exit code and reason, and events show probe failures or OOM kills. Exit code 137 with reason OOMKilled is memory; 137 without OOM is usually SIGKILL from a failed liveness probe or grace period expiry; 1 or other app codes are application errors; 127 or 126 mean the command was not found or not executable.",
      "Next, logs from the previous instance with kubectl logs --previous, because the current container may have just restarted and has nothing yet. Typical causes are missing or wrong config and env vars, a missing Secret key, a dependency unavailable at startup, wrong command or args, a read-only filesystem the app tries to write to, or a liveness probe killing a slow-starting app.",
      "If logs are empty, I run the image interactively with a different command, or use kubectl debug to copy the pod with the command overridden to sleep, then exec in and start the process by hand. For liveness-induced restarts, a startup probe or relaxed thresholds is the fix rather than removing the probe."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl describe pod api-7d9c8-x2l4q | sed -n '/Last State/,/Ready/p'",
        "kubectl logs api-7d9c8-x2l4q --previous --all-containers",
        "kubectl get events --field-selector involvedObject.name=api-7d9c8-x2l4q --sort-by=.lastTimestamp",
        "# copy the pod with a harmless command and poke around",
        "kubectl debug api-7d9c8-x2l4q -it --copy-to=api-debug --container=api -- sh"
      ]
    },
    followups: [
      "What does exit code 137 tell you, and how do you tell OOM from a liveness kill?",
      "How do you debug a distroless image with no shell?"
    ]
  },
  {
    id: "k8s-imagepullbackoff",
    cat: "Troubleshooting scenarios",
    level: "E",
    q: "Pods are stuck in ImagePullBackOff. What do you check?",
    a: [
      "kubectl describe pod shows the exact pull error in events, and the message usually points straight at the cause. Not found or manifest unknown means a wrong image name, tag or registry, or the tag was never pushed. Unauthorized or denied means credentials: missing imagePullSecrets, a secret in the wrong namespace or wrong format, an expired token, or on clouds a node role without permission to pull from the registry (for example missing ECR read permissions).",
      "Network errors such as i/o timeout or TLS failures point to egress: private nodes without NAT or a registry VPC endpoint, a proxy, a firewall, or a registry using a certificate the node does not trust. Rate limiting (toomanyrequests from Docker Hub) is common in clusters that pull public images anonymously; use a pull-through cache or mirror.",
      "To isolate, I try the pull from the node with crictl pull using the same image reference. Architecture mismatch (an amd64-only image on arm64 nodes) shows up as exec format error after the pull, so it is a CrashLoop rather than a pull error, but it often appears in the same conversation."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl describe pod web-5f6c-abc12 | grep -A5 -i 'failed'",
        "kubectl get pod web-5f6c-abc12 -o jsonpath='{.spec.imagePullSecrets}'",
        "kubectl get secret regcred -n web -o jsonpath='{.data.\\.dockerconfigjson}' | base64 -d | jq '.auths | keys'",
        "# on the node",
        "sudo crictl pull registry.example.com/web:2.4.1"
      ]
    },
    followups: [
      "How would you avoid Docker Hub rate limits cluster-wide?",
      "How do nodes authenticate to ECR or Artifact Registry without imagePullSecrets?"
    ]
  },
  {
    id: "k8s-pending-pods",
    cat: "Troubleshooting scenarios",
    level: "M",
    q: "New pods are stuck in Pending. Walk me through your investigation.",
    a: [
      "kubectl describe pod and read the FailedScheduling event, which summarises why each group of nodes was rejected, for example 0/12 nodes are available: 4 Insufficient cpu, 6 node(s) had untolerated taint, 2 node(s) didn't match pod topology spread constraints. That message tells me which branch to follow.",
      "Insufficient CPU or memory means requests do not fit allocatable capacity (look at kubectl describe node allocated resources, not actual usage); either the requests are too large, a ResourceQuota is near its limit, or the autoscaler is not adding nodes, in which case I check cluster-autoscaler or Karpenter logs for reasons such as max node group size, no instance type matching, or cloud capacity errors. Taints, node selectors and affinity issues are config mismatches. Volume issues show as unbound PVC or volume node affinity conflict, usually zonal disks. Pending with no events at all can mean a scheduler problem or a custom schedulerName that nothing serves.",
      "Two subtle ones: a pod requesting more than any single node can offer will never schedule, even with autoscaling, and a ResourceQuota violation actually prevents pod creation, so the Deployment shows fewer pods with a FailedCreate event on the ReplicaSet rather than a Pending pod."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get pods -A --field-selector status.phase=Pending",
        "kubectl describe pod worker-6b7f-q9zt2 | sed -n '/Events/,$p'",
        "kubectl describe node ip-10-0-3-21 | sed -n '/Allocated resources/,/Events/p'",
        "kubectl describe rs -n jobs | grep -i -A3 failedcreate",
        "kubectl -n kube-system logs deploy/cluster-autoscaler --tail=100 | grep -i 'scale-up'"
      ]
    },
    followups: [
      "Why can a node show 30 percent CPU usage yet reject a pod for insufficient CPU?",
      "How would you see why Karpenter did not launch a node?"
    ]
  },
  {
    id: "k8s-oomkilled",
    cat: "Troubleshooting scenarios",
    level: "M",
    q: "A container keeps getting OOMKilled. How do you investigate and fix it?",
    a: [
      "Confirm it first: kubectl describe shows Last State Terminated, reason OOMKilled, exit code 137. That means the container exceeded its own memory limit and the kernel killed it inside its cgroup. Distinguish this from node-level eviction under memory pressure (the pod shows Evicted and the node has a MemoryPressure condition) and from a host-level OOM, which shows up in the node's kernel log.",
      "Then look at the memory curve in metrics, specifically container_memory_working_set_bytes against the limit. A steady climb until death is a leak; a sudden spike is a large request, batch or cache load; a flat line just under the limit means the limit is simply too low for normal operation. Runtimes matter: older JVMs or misconfigured ones size the heap without regard to the cgroup, and off-heap memory, thread stacks and native buffers count too. For Java I set MaxRAMPercentage; for Go GOMEMLIMIT; for Node.js max-old-space-size.",
      "The fix is either raising the limit based on real peak usage plus headroom, fixing the leak (heap dumps, profiling), or bounding the work (smaller batches, cache sizes). VPA in recommendation mode gives data-driven numbers. Raising limits without understanding the curve just moves the crash later."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get pod report-gen-0 -o jsonpath='{.status.containerStatuses[0].lastState.terminated}'",
        "kubectl top pod report-gen-0 --containers",
        "# PromQL: working set vs limit over the last day",
        "# container_memory_working_set_bytes{pod=\"report-gen-0\",container=\"app\"}",
        "# kube_pod_container_resource_limits{pod=\"report-gen-0\",resource=\"memory\"}"
      ]
    },
    followups: [
      "Why is working set used rather than RSS or total usage?",
      "How does the JVM decide heap size inside a container?"
    ]
  },
  {
    id: "k8s-node-notready",
    cat: "Troubleshooting scenarios",
    level: "M",
    q: "A node shows NotReady. What do you check and in what order?",
    a: [
      "NotReady means the node controller stopped receiving heartbeats (the node Lease and status updates) from the kubelet, or the kubelet itself reports not ready. kubectl describe node shows the conditions and the reason: the Ready condition message often says the container runtime is down or the network plugin is not ready, and pressure conditions point at disk, memory or PID exhaustion.",
      "Then I get onto the node (SSH or the cloud's session manager) and check, in order: is kubelet running (systemctl status kubelet, journalctl -u kubelet); is the container runtime running and responsive (systemctl status containerd, crictl info); is the CNI agent pod on that node healthy; disk space on root and the image filesystem; can the node reach the API server (DNS, security groups, expired kubelet client certificate); and the kernel log for OOM or hardware errors.",
      "Meanwhile workloads: after the node has been unreachable for the default tolerationSeconds of 300, pods are evicted via the NoExecute taint and replaced elsewhere, but StatefulSet pods are not force-replaced because the system cannot be sure the old pod is dead. If the node is truly gone, I delete the Node object (or let the cloud controller do it) so StatefulSet pods and volumes can move. In the cloud the fastest fix is often to replace the node, but I capture logs first so it does not keep happening."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl describe node ip-10-0-5-14 | sed -n '/Conditions/,/Addresses/p'",
        "kubectl get pods -A -o wide --field-selector spec.nodeName=ip-10-0-5-14",
        "# on the node",
        "systemctl status kubelet containerd --no-pager",
        "journalctl -u kubelet --since '30 min ago' --no-pager | tail -50",
        "df -h / /var/lib/containerd; dmesg -T | tail -30"
      ]
    },
    followups: [
      "Why are StatefulSet pods not rescheduled automatically when a node dies?",
      "How would you detect and auto-remediate bad nodes?"
    ]
  },
  {
    id: "k8s-503-no-endpoints",
    cat: "Troubleshooting scenarios",
    level: "M",
    q: "Users get 503 errors from the ingress or gateway for one service. How do you troubleshoot?",
    a: [
      "A 503 from the edge proxy usually means it has no healthy upstream. I check whether the backend Service has ready endpoints. If not, pods are failing readiness (describe a pod, look at probe failures and logs), the selector does not match after a label change, or all pods were evicted or are crash looping.",
      "If endpoints exist, I check the route itself: the Ingress or HTTPRoute references the right Service name and port, the controller accepted it (HTTPRoute status conditions like Accepted and ResolvedRefs, or the ingress controller logs for configuration errors), and whether a NetworkPolicy blocks the controller's namespace from reaching the app. Controller logs show the upstream errors with the pod IP, which tells me whether connections are refused, timing out or reset.",
      "If 503s are intermittent and line up with deployments, it is the classic termination race: pods are removed from endpoints at roughly the same time they receive SIGTERM, and the proxy or cloud load balancer still sends requests to them for a few seconds. The fix is a preStop sleep long enough for endpoint propagation, graceful shutdown in the app, and readiness gates or pod-IP targets on cloud load balancers."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get endpointslices -n shop -l kubernetes.io/service-name=checkout",
        "kubectl get httproute checkout -n shop -o jsonpath='{.status.parents[*].conditions}' | jq",
        "kubectl -n gateway-system logs deploy/envoy-gateway --tail=200 | grep -i checkout",
        "kubectl get events -n shop --sort-by=.lastTimestamp | tail -20"
      ]
    },
    followups: [
      "How long should a preStop sleep be and why?",
      "What is a pod readiness gate used for with cloud load balancers?"
    ]
  },
  {
    id: "k8s-dns-intermittent",
    cat: "Troubleshooting scenarios",
    level: "H",
    q: "Applications report intermittent DNS lookup failures and 5 second delays. How do you investigate?",
    a: [
      "A delay of almost exactly five seconds is a strong hint: that is the default resolver timeout, so a query packet was dropped and retried. A well-known cause is a conntrack race when glibc sends A and AAAA queries in parallel over UDP from the same socket, and one gets dropped during NAT insertion. Other causes are CoreDNS overloaded or throttled by CPU limits, too few replicas, upstream resolver limits (for example per-ENI packet limits on cloud DNS resolvers), and ndots amplification multiplying query volume.",
      "Investigation: check CoreDNS pods for restarts, CPU throttling, and its Prometheus metrics (request rate, SERVFAIL and latency histograms, forward errors); enable the log plugin briefly to see query patterns; check conntrack stats on nodes for insert failures (conntrack -S); and reproduce from a pod with a loop of lookups to measure failure rate and correlate with nodes.",
      "Fixes, roughly in order of impact: deploy NodeLocal DNSCache so pods talk to a local cache over a link-local IP and upstream uses TCP, which sidesteps the conntrack race; reduce ndots or use FQDNs for external names; scale CoreDNS (and remove tight CPU limits) and spread it across nodes and zones; enable caching and tune the forward plugin. On musl-based images (Alpine) resolver behaviour differs, which can cause its own surprises with search domains."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl -n kube-system get pods -l k8s-app=kube-dns -o wide",
        "kubectl -n kube-system top pods -l k8s-app=kube-dns",
        "kubectl run dnstest --rm -it --image=nicolaka/netshoot -- bash -c 'for i in $(seq 1 200); do dig +short +tries=1 +time=2 api.example.com >/dev/null || echo fail; done | sort | uniq -c'",
        "# on a node",
        "sudo conntrack -S | grep -o 'insert_failed=[0-9]*'"
      ]
    },
    followups: [
      "How does NodeLocal DNSCache avoid the conntrack race?",
      "Which CoreDNS metrics would you alert on?"
    ]
  },
  {
    id: "k8s-pod-stuck-terminating",
    cat: "Troubleshooting scenarios",
    level: "M",
    q: "A pod has been stuck in Terminating for an hour. Why does that happen and how do you resolve it?",
    a: [
      "Deleting a pod sets deletionTimestamp; the kubelet runs preStop hooks, sends SIGTERM, waits the grace period, sends SIGKILL, cleans up volumes and networking, then confirms deletion to the API server. A pod stays Terminating when any part of that does not complete: the node is down or unreachable so the kubelet cannot confirm; a finalizer on the pod has not been removed by its controller; volumes cannot unmount (stuck NFS, CSI driver unhealthy); or the runtime is wedged and cannot kill the container.",
      "I check where the pod is scheduled and whether that node is Ready, look at metadata.finalizers, and read kubelet logs on that node for unmount or kill errors. If the node is gone, deleting the Node object lets the pod garbage-collect; with the non-graceful node shutdown feature you can taint an out-of-service node to force cleanup and volume detach.",
      "Force deletion (--grace-period=0 --force) only removes the object from the API; it does not guarantee the process is dead. For Deployment pods that is usually fine, but for StatefulSet pods it can lead to two pods with the same identity writing to the same volume, so I only force-delete StatefulSet pods when I am sure the node is truly down or fenced."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get pod db-1 -o jsonpath='{.spec.nodeName}{\"  \"}{.metadata.finalizers}{\"  \"}{.metadata.deletionTimestamp}'",
        "kubectl get node $(kubectl get pod db-1 -o jsonpath='{.spec.nodeName}')",
        "# remove a stuck finalizer only if you know its controller is gone",
        "kubectl patch pod db-1 --type=merge -p '{\"metadata\":{\"finalizers\":null}}'",
        "# out-of-service taint for a node that is really dead",
        "kubectl taint node ip-10-0-5-14 node.kubernetes.io/out-of-service=nodeshutdown:NoExecute"
      ]
    },
    followups: [
      "Why is force-deleting a StatefulSet pod dangerous?",
      "What does the out-of-service taint change compared to waiting?"
    ]
  },
  {
    id: "k8s-namespace-stuck-terminating",
    cat: "Troubleshooting scenarios",
    level: "H",
    q: "A namespace has been stuck in Terminating for days. How do you fix it properly?",
    a: [
      "The namespace controller must delete every object in the namespace before removing the namespace's own kubernetes finalizer. It gets stuck in two ways: it cannot discover all resource types because an aggregated API service is unavailable (often a broken metrics-server, so discovery for metrics.k8s.io fails), or some objects inside have finalizers that their controller will never remove, typically because the operator was uninstalled before its custom resources were deleted.",
      "kubectl get namespace -o yaml shows status conditions that name the problem: NamespaceDeletionDiscoveryFailure, NamespaceContentRemaining or NamespaceFinalizersRemaining. For a discovery failure, kubectl get apiservice shows which one is unavailable; fix it or delete that APIService. For remaining content, list every namespaced resource type in that namespace and look for objects with finalizers.",
      "The right fix is to restore the controller so it can clean up its external resources (load balancers, DNS records, cloud disks), or knowingly patch the finalizers off the remaining objects if those external resources are already gone. Removing the namespace finalizer through the finalize subresource is the last resort: it can leave orphaned objects in etcd and orphaned cloud resources, so I only do that after understanding what will leak."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get ns old-team -o jsonpath='{.status.conditions}' | jq",
        "kubectl get apiservice | grep -v True",
        "# find everything still in the namespace",
        "kubectl api-resources --verbs=list --namespaced -o name | xargs -n1 kubectl get -n old-team --ignore-not-found --show-kind -o name",
        "# strip finalizers from a specific leftover custom resource",
        "kubectl patch kafkatopic orders -n old-team --type=merge -p '{\"metadata\":{\"finalizers\":[]}}'"
      ]
    },
    followups: [
      "What external resources might leak when you remove finalizers?",
      "How would you prevent this when uninstalling operators?"
    ]
  },
  {
    id: "k8s-apiserver-etcd-latency",
    cat: "Troubleshooting scenarios",
    level: "H",
    q: "kubectl is slow, controllers lag and you see API server timeouts. How do you find out whether it is the API server or etcd?",
    a: [
      "Start with API server metrics: apiserver_request_duration_seconds by verb and resource shows whether all requests are slow or only some, apiserver_flowcontrol metrics show whether API Priority and Fairness is queueing or rejecting (429s), and apiserver_storage and etcd request duration metrics show time spent waiting on etcd. If etcd latency is high too, the problem is likely below the API server.",
      "Common API server-side causes: a client doing expensive unpaginated LIST calls across the cluster (an operator without informers, a monitoring tool listing all pods every few seconds), huge objects or many CRDs, webhooks adding latency to every write, and too little CPU or memory on control plane nodes. Audit logs and the apf metrics by flow schema identify the noisy user agent.",
      "On etcd: etcd_disk_wal_fsync_duration_seconds and backend commit duration should be in the low milliseconds at p99; higher means slow disks or noisy neighbours. Watch leader changes (network or disk problems), database size against quota (an alarm makes etcd read-only), and fragmentation. Fixes are faster dedicated SSDs, defragmenting members one at a time, cutting object churn (for example events or a controller spamming updates), and scaling control plane nodes. On managed clusters I look at the provider's control plane metrics and then mostly fix the client side."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get --raw /metrics | grep -E 'apiserver_flowcontrol_rejected_requests_total|etcd_request_duration_seconds_count' | head",
        "kubectl get --raw '/readyz?verbose' | grep -v ok",
        "# etcd health and size",
        "etcdctl endpoint status --cluster -w table",
        "etcdctl alarm list",
        "# defragment one member at a time, never all at once",
        "etcdctl --endpoints=https://10.0.0.12:2379 defrag"
      ]
    },
    followups: [
      "How does API Priority and Fairness decide what to throttle?",
      "Why defragment etcd members one at a time?"
    ]
  },
  {
    id: "k8s-rollout-stuck",
    cat: "Troubleshooting scenarios",
    level: "M",
    q: "kubectl rollout status hangs and the Deployment never finishes updating. What is going on?",
    a: [
      "A rollout progresses only when new pods become Ready. kubectl rollout status hangs because the new ReplicaSet's pods are Pending, crash looping, failing readiness, or cannot be created at all. After progressDeadlineSeconds the Deployment gets a Progressing condition with reason ProgressDeadlineExceeded, but it does not roll back on its own.",
      "I look at kubectl describe deployment for conditions, then the new ReplicaSet (FailedCreate events from quota or admission rejections such as Pod Security or a Kyverno policy), then the new pods (Pending reasons, CrashLoopBackOff, readiness failures). With maxUnavailable 0, a new version that never becomes Ready leaves old pods serving, which is good for users but means the rollout sits half-done forever.",
      "Remediation: kubectl rollout undo to the previous revision while I investigate, or fix forward. Other subtle causes: a PDB does not block a rollout, but insufficient capacity for surge pods does; and a broken image in only one container of a multi-container pod. In GitOps setups I roll back in Git, otherwise the controller reapplies the broken version."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl rollout status deploy/api -n shop --timeout=2m",
        "kubectl describe deploy api -n shop | sed -n '/Conditions/,/Events/p'",
        "kubectl get rs -n shop -l app=api",
        "kubectl rollout history deploy/api -n shop",
        "kubectl rollout undo deploy/api -n shop --to-revision=41"
      ]
    },
    followups: [
      "How would you add automatic rollback on failed health checks?",
      "Why does rollout undo cause drift in a GitOps setup?"
    ]
  },
  {
    id: "k8s-evicted-disk-pressure",
    cat: "Troubleshooting scenarios",
    level: "M",
    q: "You find dozens of pods in Evicted state with a DiskPressure message. What happened and what do you do?",
    a: [
      "The kubelet monitors the node filesystem and the image filesystem. When available space or inodes cross eviction thresholds (hard defaults such as nodefs.available under 10 percent and imagefs.available under 15 percent), it sets the DiskPressure condition, taints the node, first tries to garbage-collect unused images and dead containers, and then evicts pods, starting with those using the most ephemeral storage relative to their requests.",
      "Typical culprits: applications writing logs or temp files to the container writable layer or emptyDir without limits, huge container log files when log rotation is misconfigured, many large images on small root disks, or core dumps. I find them with du on the node under the containerd and kubelet pod directories, crictl stats, and the kubelet stats summary endpoint, which reports ephemeral storage usage per pod.",
      "Fixes: set ephemeral-storage requests and limits so a single noisy pod is evicted rather than everyone, put sizeLimit on emptyDir volumes, configure containerLogMaxSize and containerLogMaxFiles in the kubelet, size node disks properly, and alert on node filesystem usage before the threshold. Evicted pods are left as Failed objects for inspection; the controller has already created replacements, so cleaning them up is cosmetic."
    ],
    code: {
      lang: "bash",
      src: [
        "kubectl get pods -A --field-selector status.phase=Failed | grep Evicted | head",
        "kubectl describe node ip-10-0-7-9 | grep -A2 DiskPressure",
        "kubectl get --raw /api/v1/nodes/ip-10-0-7-9/proxy/stats/summary | jq '.pods[] | {pod: .podRef.name, eph: .[\"ephemeral-storage\"].usedBytes}' | head -40",
        "# cleanup the leftover failed pod objects",
        "kubectl delete pods -A --field-selector status.phase=Failed"
      ]
    },
    followups: [
      "What is the difference between soft and hard eviction thresholds?",
      "How do ephemeral-storage limits get enforced?"
    ]
  },

  // ===================== Production and operations =====================
  {
    id: "k8s-multi-tenancy",
    cat: "Production and operations",
    level: "M",
    q: "How do you run multiple teams on one cluster safely, and when would you give them separate clusters instead?",
    a: [
      "Soft multi-tenancy on a shared cluster uses namespaces as the unit of tenancy, with RBAC per team, ResourceQuotas for CPU, memory, storage and object counts, LimitRanges for default requests and limits, Pod Security Admission at baseline or restricted, default-deny NetworkPolicies, and admission policies that stop tenants creating cluster-scoped or risky resources. Dedicated node pools with taints can isolate noisy or sensitive workloads. Tools like Capsule or hierarchical namespaces help manage many namespaces per team.",
      "The limits: the control plane, CRDs, cluster-scoped resources and the kernel are shared. One tenant's CRD upgrade or webhook can affect everyone, a container escape compromises the node, and API server load from one team slows others. Virtual clusters (for example vcluster) give each tenant their own API server running inside a host cluster, a middle ground for dev and CI environments.",
      "I choose separate clusters for hard trust boundaries (different customers, regulated versus non-regulated data), different upgrade cadences, very different scaling or compliance needs, or blast radius reduction for critical systems. The cost is operational overhead, which is acceptable only with strong automation: cluster provisioning as code, GitOps for add-ons, and centralised observability and policy."
    ],
    code: {
      lang: "yaml",
      src: [
        "apiVersion: v1",
        "kind: ResourceQuota",
        "metadata: { name: team-a, namespace: team-a }",
        "spec:",
        "  hard:",
        "    requests.cpu: \"40\"",
        "    requests.memory: 160Gi",
        "    limits.memory: 200Gi",
        "    persistentvolumeclaims: \"30\"",
        "    services.loadbalancers: \"2\""
      ]
    },
    followups: [
      "Why does a ResourceQuota on CPU force every pod to set requests?",
      "How would you charge back costs per team?"
    ]
  },
  {
    id: "k8s-cost-optimisation",
    cat: "Production and operations",
    level: "M",
    q: "Your Kubernetes bill doubled in six months. How would you bring it down?",
    a: [
      "First get visibility: allocate cost per namespace, team and workload with OpenCost or Kubecost (or the cloud's split cost allocation data), and compare requested resources against actual usage. In most clusters the biggest waste is requests far above usage, so nodes are full on paper and idle in reality.",
      "Then the main levers: right-size requests using VPA recommendations or historical percentiles; enable bin-packing and consolidation (Karpenter consolidation, or cluster-autoscaler scale-down tuning); use spot or preemptible capacity for stateless and batch workloads with proper PDBs and diversified instance types; use savings plans or committed use discounts for the steady baseline; choose cheaper instance families (ARM-based nodes are often significantly cheaper for the same work if images are multi-arch); and scale non-production environments to zero outside working hours.",
      "Watch the hidden costs too: cross-zone data transfer (topology-aware routing helps), NAT gateway traffic from image pulls and external calls (use VPC endpoints and registry caches), idle load balancers and orphaned volumes and snapshots, and log and metrics ingestion volume. I make cost a visible dashboard per team so it stays down after the clean-up."
    ],
    followups: [
      "How do you run critical services safely on spot instances?",
      "Which cost would you tackle first and why?"
    ]
  },
  {
    id: "k8s-observability",
    cat: "Production and operations",
    level: "M",
    q: "How do you set up observability for a Kubernetes platform?",
    a: [
      "Metrics: Prometheus (or a managed or scalable variant such as Mimir, Thanos or the cloud's managed Prometheus) scraping kube-state-metrics for object state, node-exporter for hosts, the kubelet and cAdvisor for container usage, and control plane components where accessible, plus application metrics. The kube-prometheus-stack chart gives a solid starting set of dashboards and alerts.",
      "Logs: a DaemonSet agent such as Fluent Bit, Vector or the OpenTelemetry Collector tailing container logs from the node and shipping to Loki, Elasticsearch or a cloud log service, with Kubernetes metadata enrichment. Kubernetes events are valuable and short-lived (one hour by default), so I export them too. Traces: OpenTelemetry SDKs or auto-instrumentation sending to Tempo, Jaeger or a vendor via the collector.",
      "What I alert on: symptom-based SLO alerts for user-facing services (error rate and latency), plus platform alerts that matter: nodes NotReady, pods crash looping or pending too long, PVCs filling, certificate expiry, API server error rate and latency, etcd fsync latency and leader changes, CoreDNS errors, and failed Jobs. I avoid alerting on every pod restart, and I watch the cost of high-cardinality labels, which is the most common way Prometheus falls over."
    ],
    followups: [
      "How would you monitor the control plane on a managed cluster?",
      "What causes high cardinality in Kubernetes metrics and how do you control it?"
    ]
  },
  {
    id: "k8s-cluster-disaster-recovery",
    cat: "Production and operations",
    level: "H",
    q: "Design disaster recovery for a production Kubernetes cluster. What if the whole region goes down?",
    a: [
      "Start from RTO and RPO per workload, because they decide the design. For the cluster itself, the best DR is being able to rebuild it from code: infrastructure as code (Terraform, Crossplane or Cluster API) for the cluster and node pools, and GitOps for every add-on and application, so a new cluster in another region converges to the same state in minutes or hours. Cluster state that is not in Git (secrets from external managers are fine, hand-made objects are not) is a DR gap.",
      "Data is the hard part. Stateless apps just redeploy. Stateful data needs replication or backups outside the failure domain: cloud database cross-region replicas, object storage replication, Velero backups and volume snapshots copied to another region, and the database's own PITR. For self-managed control planes, etcd snapshots off-site, though for a region loss I would rebuild rather than restore etcd into a new region, since restored objects reference nodes, volumes and load balancers that no longer exist.",
      "Topologies range from backup-and-restore (cheapest, slowest), to pilot light or warm standby (a smaller cluster running in the second region with data replicating), to active-active with global load balancing (fastest, most expensive, and needs the application to handle multi-region data). Whatever the choice, DNS or global load balancer failover must be scripted, and the plan is only real if we run game days that actually fail over and measure the RTO."
    ],
    followups: [
      "What is in etcd that you cannot get back from Git?",
      "How would you test DR without affecting production?",
      "How do you handle secrets in the recovery region?"
    ]
  },
  {
    id: "k8s-gitops-cluster-config",
    cat: "Production and operations",
    level: "M",
    q: "How do you manage cluster configuration with GitOps, and what are the pitfalls?",
    a: [
      "With Argo CD or Flux, Git is the desired state and an in-cluster controller continuously reconciles the cluster to it, reporting drift. I structure repositories into platform add-ons (CNI, ingress or gateway, cert-manager, external-secrets, monitoring, policies) and application manifests, with per-environment overlays via Kustomize or Helm values, and promote changes between environments through pull requests. For many clusters, Argo CD ApplicationSets or Flux with per-cluster kustomizations generate the apps from a cluster list.",
      "Benefits are auditability (every change is a reviewed commit), easy rollback by revert, drift detection, and fast cluster rebuilds for DR. Humans get read-only kubectl in production, and break-glass access is audited.",
      "Pitfalls: secrets need SOPS, Sealed Secrets or External Secrets since plain Secrets cannot go in Git; ordering matters (CRDs before custom resources, namespaces before workloads), handled with sync waves or Flux dependsOn; automatic pruning can delete things you did not expect, including CRDs and therefore all their resources, so I disable prune for CRDs and critical objects; fields mutated by other controllers (HPA replicas, injected sidecars) cause permanent drift unless ignored; and a single Argo CD instance managing many clusters becomes a high-value target and a single point of failure."
    ],
    followups: [
      "Argo CD or Flux: which would you pick and why?",
      "How do you handle an emergency hotfix with GitOps?"
    ]
  },
  {
    id: "k8s-production-cluster-design",
    cat: "Production and operations",
    level: "H",
    q: "You are asked to design a production Kubernetes platform from scratch. What decisions do you make?",
    a: [
      "Managed or self-managed first: unless there is a strong reason (on-prem, sovereignty, edge), I choose a managed control plane (EKS, GKE, AKS) so the team spends time on the platform, not on etcd. The cluster spans three availability zones with a private API endpoint, node pools split by purpose (system add-ons with a taint, general workloads, specialised GPU or memory pools), and node autoscaling with Karpenter or the cluster autoscaler. I plan IP ranges for pods and services up front, because changing them later is painful.",
      "Platform add-ons, all installed through GitOps: a CNI that supports NetworkPolicy and good observability (often Cilium or the cloud's CNI with a policy engine), Gateway API controller, cert-manager, external-dns, External Secrets Operator, CSI drivers with sensible default StorageClasses, metrics and logging and tracing stack, a policy engine (Kyverno or Gatekeeper) plus Pod Security Admission, and Velero for backups.",
      "Security and tenancy: SSO for human access mapped to RBAC groups, workload identity for cloud access, encrypted secrets with KMS, image signing and allowed registries, default-deny networking, and audit logs shipped off-cluster. Developer experience: namespace-as-a-service with quotas and templates, golden Helm charts or a platform abstraction, and CI that deploys through Git.",
      "Operations: an upgrade cadence that stays within the supported window (at least two minor upgrades a year), staging that mirrors production, SLOs and alerting, cost allocation per team, and documented DR with game days. I would also decide early between one large cluster per environment or several smaller ones per domain, based on blast radius and team boundaries."
    ],
    followups: [
      "How many clusters would you run and how would you split them?",
      "Which add-on would you consider the most risky to operate?",
      "How do you keep developers productive without giving them cluster-admin?"
    ]
  },
  {
    id: "k8s-multi-cluster",
    cat: "Production and operations",
    level: "H",
    q: "How do you operate many clusters consistently, and how does traffic move between them?",
    a: [
      "Consistency comes from treating clusters as cattle: provisioning through Terraform modules or Cluster API with a small number of standard configurations, GitOps with a fleet-level structure (Argo CD ApplicationSets with cluster generators, or Flux with per-cluster overlays) so add-ons and policies are defined once and rolled out in waves, and central policy, identity and observability. Upgrades go through rings: dev clusters, then a canary production cluster, then the rest.",
      "For traffic, the simplest pattern is independent clusters behind a global load balancer or DNS-based routing with health checks, each cluster serving the full application. When services need to call across clusters, options include a multi-cluster service mesh (Istio multi-primary, Cilium Cluster Mesh, Linkerd multicluster), the Multi-Cluster Services API with ServiceExport and ServiceImport where the provider implements it (for example GKE multi-cluster services), or plain internal load balancers and DNS.",
      "Trade-offs: cross-cluster calls add latency and failure modes, so I keep tightly coupled services in the same cluster and use multiple clusters for isolation, regions and blast radius rather than as one giant distributed system. Fleet tooling itself (the central Argo CD, the observability backend) must not become a single point of failure for all clusters' runtime; clusters should keep serving if the management plane is down."
    ],
    followups: [
      "How would you roll out a risky add-on change across 50 clusters?",
      "When is a service mesh worth its operational cost for multi-cluster?"
    ]
  }
];
