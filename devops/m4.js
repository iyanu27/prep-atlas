window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  id: "m4",
  order: 4,
  title: "Kubernetes",
  blurb: "Understand how Kubernetes works under the hood, run workloads that survive real production traffic, and ship them with Helm, Kustomize and GitOps. This is the module most platform and SRE interviews lean on hardest.",
  lessons: [
    {
      id: "k8s-architecture",
      title: "Architecture and core objects",
      mins: 120,
      summary: "You will be able to explain how the control plane and nodes cooperate to keep a cluster in its desired state. You will create and debug Pods, Deployments, Services, ConfigMaps and Secrets with kubectl, and use labels and namespaces to organize them.",
      sections: [
        {
          h: "Kubernetes is a desired-state engine",
          p: [
            "Kubernetes does not run commands for you. You write down what you want, as objects stored in the API server, and controllers keep working until reality matches. This is the reconciliation loop: observe current state, compare with desired state, act to close the gap, repeat.",
            "This model explains most behavior you will see. Delete a Pod owned by a Deployment and a new one appears, because a controller noticed the count dropped. Edit a Deployment and Pods roll, because the desired template changed. Interviewers love asking you to trace exactly which controller does what.",
            "Every object has a spec (what you asked for) and a status (what the system observed). When something is stuck, compare the two and read the events."
          ]
        },
        {
          h: "Control plane and node components",
          p: [
            "The control plane is the brain. The API server is the only component that talks to etcd; everything else, including kubectl and the kubelet, goes through the API server. etcd is a consistent key-value store that holds all cluster state, so losing it without a backup means losing the cluster definition.",
            "The scheduler watches for Pods with no node assigned and picks a node based on resource requests, affinity, taints and tolerations, and topology spread. The controller manager runs the built-in controllers: Deployment, ReplicaSet, Node, Job, EndpointSlice and more. On cloud clusters a cloud controller manager handles load balancers and node lifecycle with the provider.",
            "Each worker node runs the kubelet, which watches the API for Pods bound to its node and asks the container runtime (containerd or CRI-O through the CRI) to start them. kube-proxy, or an eBPF replacement such as Cilium, programs Service routing on the node. The kubelet also runs probes and reports Pod status back."
          ],
          list: [
            "kube-apiserver: authn, authz, admission, validation, then persist to etcd",
            "etcd: Raft-based store; run 3 or 5 members for quorum; back it up",
            "kube-scheduler: filters nodes that fit, then scores the rest",
            "kube-controller-manager: runs reconciliation loops for built-in objects",
            "kubelet: node agent; runs Pods, probes, reports status",
            "container runtime: containerd or CRI-O; Docker shim was removed in 1.24"
          ]
        },
        {
          h: "What happens when you run kubectl apply",
          p: [
            "kubectl sends the manifest to the API server. The request passes authentication, RBAC authorization and admission controllers (which may mutate or reject it), then is written to etcd. The Deployment controller sees a new Deployment and creates a ReplicaSet. The ReplicaSet controller creates Pod objects.",
            "The scheduler sees unscheduled Pods and writes a node name into each one. The kubelet on that node sees the binding, pulls the image, sets up networking through the CNI plugin, and starts containers. Status flows back to the API server. Nothing calls anything directly; every component watches the API and reacts."
          ]
        },
        {
          h: "Workload objects: Pod, ReplicaSet, Deployment",
          p: [
            "A Pod is one or more containers that share a network namespace and volumes, scheduled together on one node. Pods are disposable and get new IPs when recreated, so you almost never create them directly. Multi-container Pods are for tightly coupled helpers such as a log shipper or a proxy sidecar.",
            "A ReplicaSet keeps N identical Pods running, matched by a label selector. A Deployment manages ReplicaSets to give you rolling updates and rollbacks: a new template creates a new ReplicaSet, which scales up while the old one scales down, governed by maxSurge and maxUnavailable.",
            "Other workload types matter too. StatefulSets give stable identity and storage, DaemonSets run one Pod per node, and Jobs and CronJobs run to completion."
          ],
          code: {
            lang: "yaml",
            src: [
              "apiVersion: apps/v1",
              "kind: Deployment",
              "metadata:",
              "  name: web",
              "  labels: { app: web }",
              "spec:",
              "  replicas: 3",
              "  selector:",
              "    matchLabels: { app: web }   # must match template labels",
              "  strategy:",
              "    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }",
              "  template:",
              "    metadata:",
              "      labels: { app: web }",
              "    spec:",
              "      containers:",
              "        - name: web",
              "          image: nginx:1.27",
              "          ports: [{ containerPort: 80 }]",
              "          envFrom:",
              "            - configMapRef: { name: web-config }"
            ]
          }
        },
        {
          h: "Services, config and isolation",
          p: [
            "A Service gives a stable virtual IP and DNS name in front of a changing set of Pods, selected by labels. Without it, clients would have to track Pod IPs themselves. The next lesson covers Service types in depth.",
            "ConfigMaps hold non-secret configuration; Secrets hold sensitive values. Both can be mounted as files or injected as environment variables. Secrets are only base64-encoded by default, so enable encryption at rest in etcd, restrict access with RBAC, and consider an external store. Env vars are read once at start, while mounted files update in place (except with subPath).",
            "Namespaces are a scope for names, RBAC, quotas and policies. They are not a security boundary by themselves; you need RBAC, NetworkPolicies and Pod Security to make them one. Labels are key-value tags you select on; annotations hold non-identifying metadata for tools."
          ]
        },
        {
          h: "kubectl essentials for debugging",
          p: [
            "Most debugging follows the same path: get, describe, logs, events, exec. Describe shows events, which explain scheduling failures, image pull errors and probe failures. Logs with --previous show why the last container instance crashed.",
            "Prefer declarative apply over imperative create in real work, so the manifests in Git stay the source of truth. Use kubectl diff before apply to see what will change."
          ],
          code: {
            lang: "bash",
            src: [
              "kubectl get pods -o wide -l app=web          # where and what IP",
              "kubectl describe pod web-7d9c-abcde          # events at the bottom",
              "kubectl logs deploy/web --previous           # last crashed container",
              "kubectl get events --sort-by=.lastTimestamp  # cluster timeline",
              "kubectl exec -it deploy/web -- sh            # shell into a container",
              "kubectl debug -it web-7d9c-abcde --image=busybox --target=web  # ephemeral debug container",
              "kubectl diff -f k8s/ && kubectl apply -f k8s/",
              "kubectl rollout status deploy/web",
              "kubectl rollout undo deploy/web              # back to previous ReplicaSet",
              "kubectl explain deployment.spec.strategy     # built-in API docs"
            ]
          }
        }
      ],
      cheats: [
        ["kubectl get pods -A", "List Pods in all namespaces"],
        ["kubectl describe pod NAME", "Spec, status and events for one Pod"],
        ["kubectl logs POD -c CONTAINER --previous", "Logs from the previous crashed container"],
        ["kubectl apply -f DIR/", "Declaratively create or update objects"],
        ["kubectl rollout undo deploy/NAME", "Roll back to the previous revision"],
        ["kubectl config use-context NAME", "Switch cluster or user context"],
        ["kubectl explain RESOURCE.FIELD", "Show schema docs for any field"],
        ["kubectl get pods --show-labels", "See labels used by selectors"],
        ["kubectl create secret generic s --from-literal=k=v --dry-run=client -o yaml", "Generate a Secret manifest without applying"],
        ["CrashLoopBackOff", "Container keeps exiting; kubelet backs off restarts"],
        ["ImagePullBackOff", "Image name, tag or registry auth is wrong"],
        ["Pending", "Not scheduled yet: no node fits, or a PVC is unbound"]
      ],
      lab: {
        goal: "Run a 3-replica Deployment on a local kind cluster, watch the reconciliation loop replace deleted Pods, then do a rolling update and a rollback.",
        steps: [
          "Create a cluster: kind create cluster --name lab, then kubectl get nodes to confirm it is Ready.",
          "Create config: kubectl create configmap web-config --from-literal=GREETING=hello.",
          "Save the Deployment from this lesson as web.yaml and run kubectl apply -f web.yaml, then kubectl get pods -l app=web -w.",
          "In another terminal delete one Pod with kubectl delete pod -l app=web --wait=false and watch a replacement appear.",
          "Expose it: kubectl expose deploy/web --port 80, then kubectl port-forward svc/web 8080:80 and curl localhost:8080.",
          "Update the image: kubectl set image deploy/web web=nginx:1.27-alpine, then kubectl rollout status deploy/web and kubectl get rs.",
          "Break it with kubectl set image deploy/web web=nginx:does-not-exist, observe ImagePullBackOff in kubectl describe, then kubectl rollout undo deploy/web."
        ],
        check: "Three Pods are Running after the delete, kubectl get rs shows multiple ReplicaSets from the rollouts, and after the undo all Pods run a valid image while kubectl rollout history deploy/web lists the revisions."
      },
      interview: [
        {
          q: "Walk me through what happens after kubectl apply for a Deployment until containers are running.",
          a: "kubectl sends the object to the API server, which authenticates, authorizes via RBAC, runs mutating and validating admission, and stores it in etcd. The Deployment controller creates a ReplicaSet, and the ReplicaSet controller creates Pod objects. The scheduler assigns each Pod to a node by writing nodeName. The kubelet on that node sees the Pod, pulls the image through the CRI runtime, calls the CNI plugin for networking, starts containers, and reports status. Every step is a controller watching the API, which is why the system self-heals."
        },
        {
          q: "What happens if etcd is lost, and how do you protect against it?",
          a: "etcd holds all cluster state, so without it the API server cannot serve or persist anything; running containers keep going but nothing can be changed or self-healed. You run an odd number of members (3 or 5) so the cluster tolerates one or two failures while keeping quorum. You take regular etcdctl snapshots stored off-cluster and test restores. On managed services like EKS or GKE the provider runs etcd, but you still need your own manifests in Git and backups of persistent data, for example with Velero."
        },
        {
          q: "What is the difference between a Deployment and a StatefulSet?",
          a: "A Deployment treats Pods as interchangeable: random names, shared or no storage, and parallel rollout. A StatefulSet gives each Pod a stable ordinal name, a stable DNS entry through a headless Service, and its own PVC from volumeClaimTemplates that follows it across rescheduling. It creates and updates Pods in order by default. Use StatefulSets for databases and clustered systems that need identity; use Deployments for stateless services, which are easier to scale and roll."
        },
        {
          q: "A Pod is stuck in Pending. How do you debug it?",
          a: "Pending means it has not been scheduled or a dependency is missing. I run kubectl describe pod and read the events, which usually say why: insufficient CPU or memory, no node matching nodeSelector or affinity, untolerated taints, or an unbound PersistentVolumeClaim. Then I check node capacity with kubectl describe nodes or kubectl top nodes, and the PVC and StorageClass if storage is involved. Fixes are lowering requests, adding nodes or letting the autoscaler do so, correcting labels or tolerations, or fixing the storage class."
        },
        {
          q: "Are Kubernetes Secrets secure?",
          a: "Not by default. They are base64-encoded, not encrypted, and anyone with get on Secrets in a namespace, or who can create a Pod that mounts them, can read them. You harden them by enabling encryption at rest with a KMS provider, tight RBAC, and avoiding env vars where logs might leak them. Many teams keep the source of truth in a manager like AWS Secrets Manager or Vault and sync with External Secrets Operator or the Secrets Store CSI driver. The trade-off is more moving parts in exchange for rotation, audit and central control."
        }
      ],
      quiz: [
        {
          q: "Which component is the only one that reads and writes etcd directly?",
          options: ["kube-scheduler", "kubelet", "kube-apiserver", "kube-controller-manager"],
          answer: 2,
          why: "All components go through the API server, which is the sole client of etcd. The scheduler and controllers watch and write via the API; the kubelet does the same from each node."
        },
        {
          q: "You delete a Pod that belongs to a Deployment. What recreates it?",
          options: ["The ReplicaSet controller", "The kubelet on the same node", "The scheduler", "kubectl, automatically"],
          answer: 0,
          why: "The ReplicaSet controller sees fewer Pods than desired and creates a new Pod object. The scheduler then places it and a kubelet runs it, but neither initiates the replacement."
        },
        {
          q: "Which statement about namespaces is true?",
          options: ["They isolate network traffic by default", "They scope names, RBAC and quotas but are not a security boundary alone", "They map one-to-one to nodes", "Cluster-scoped objects like Nodes live in kube-system"],
          answer: 1,
          why: "Namespaces scope names and policy. Pods in different namespaces can talk freely unless NetworkPolicies say otherwise. Nodes and PersistentVolumes are cluster-scoped, not in any namespace."
        },
        {
          q: "A container shows CrashLoopBackOff. Which command most directly shows why it exited?",
          options: ["kubectl get nodes", "kubectl rollout history", "kubectl top pod", "kubectl logs POD --previous"],
          answer: 3,
          why: "The previous container instance's logs show the crash output. describe also helps with exit codes and events, but the other options do not show the application's failure."
        }
      ]
    },
    {
      id: "k8s-networking-storage",
      title: "Networking and storage",
      mins: 120,
      summary: "You will be able to explain the Kubernetes network model, pick the right Service type, route HTTP traffic with Ingress or Gateway API, and lock traffic down with NetworkPolicies. You will also provision persistent storage with PVCs and StorageClasses and know when a StatefulSet is required.",
      sections: [
        {
          h: "The network model: every Pod gets an IP",
          p: [
            "Kubernetes requires a flat network. Every Pod gets its own IP, and every Pod can reach every other Pod without NAT, across nodes. Containers in the same Pod share that IP and talk over localhost.",
            "Kubernetes does not implement this itself. A CNI plugin does: Calico, Cilium, Flannel, or a cloud plugin like the AWS VPC CNI, which hands Pods real VPC IPs. The choice affects IP address planning, NetworkPolicy support, performance and observability. On EKS with the VPC CNI, running out of subnet IPs is a classic scaling failure."
          ]
        },
        {
          h: "Services and kube-proxy",
          p: [
            "A Service selects Pods by label and gets a stable ClusterIP. The EndpointSlice controller tracks which ready Pods back it. kube-proxy on each node watches Services and EndpointSlices and programs iptables or IPVS rules (or nftables in newer releases) so traffic to the ClusterIP is load-balanced to a Pod. Cilium can replace kube-proxy entirely with eBPF.",
            "Only Pods passing their readiness probe are added to endpoints. That is why readiness matters for zero-downtime deploys."
          ],
          list: [
            "ClusterIP: internal virtual IP; the default and most common",
            "NodePort: opens a port (30000-32767) on every node; mostly a building block",
            "LoadBalancer: asks the cloud for an external load balancer pointing at the Service",
            "ExternalName: a DNS CNAME to something outside the cluster; no proxying",
            "Headless (clusterIP: None): no virtual IP; DNS returns Pod IPs directly, used by StatefulSets"
          ]
        },
        {
          h: "DNS inside the cluster",
          p: [
            "CoreDNS gives every Service a name of the form service.namespace.svc.cluster.local. Pods in the same namespace can use just the short name. The search domains in each Pod's resolv.conf make this work.",
            "A common performance trap is the ndots:5 default. Lookups for external names like api.example.com get tried against several cluster search domains first, multiplying DNS queries. Use fully qualified names with a trailing dot for hot external calls, tune dnsConfig, or run NodeLocal DNSCache."
          ]
        },
        {
          h: "Ingress, Gateway API and NetworkPolicies",
          p: [
            "Ingress routes HTTP by host and path to Services, implemented by a controller such as ingress-nginx, Traefik or a cloud load balancer controller. It is simple but limited, and advanced features end up in controller-specific annotations. Note that the community ingress-nginx project has been retired, so new platforms should plan for a maintained controller or Gateway API.",
            "Gateway API is the successor. It splits roles: platform teams own GatewayClass and Gateway (listeners, TLS), while app teams own HTTPRoute and similar route objects. It supports header matching, traffic splitting and cross-namespace routing in the spec itself, so configs are more portable.",
            "By default all Pods can talk to all Pods. A NetworkPolicy selects Pods and allows specific ingress or egress; once a Pod is selected by any policy for a direction, everything not allowed in that direction is denied. Policies need a CNI that enforces them; Flannel alone does not. A good baseline is default-deny per namespace, then explicit allows, remembering to allow DNS egress."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Default deny all ingress and egress in the namespace",
              "apiVersion: networking.k8s.io/v1",
              "kind: NetworkPolicy",
              "metadata: { name: default-deny, namespace: shop }",
              "spec:",
              "  podSelector: {}",
              "  policyTypes: [Ingress, Egress]",
              "---",
              "# Allow only frontend Pods to reach api on 8080",
              "apiVersion: networking.k8s.io/v1",
              "kind: NetworkPolicy",
              "metadata: { name: api-from-frontend, namespace: shop }",
              "spec:",
              "  podSelector: { matchLabels: { app: api } }",
              "  policyTypes: [Ingress]",
              "  ingress:",
              "    - from: [{ podSelector: { matchLabels: { app: frontend } } }]",
              "      ports: [{ port: 8080, protocol: TCP }]"
            ]
          }
        },
        {
          h: "Persistent storage: PV, PVC, StorageClass",
          p: [
            "A PersistentVolumeClaim is a request for storage: size, access mode and class. A PersistentVolume is the actual disk. A StorageClass names a CSI provisioner (for example ebs.csi.aws.com) and parameters, so claims are fulfilled dynamically without an admin pre-creating disks.",
            "Access modes matter. ReadWriteOnce means one node can mount it read-write, which fits block storage like EBS. ReadWriteMany needs a shared filesystem like EFS or NFS. ReadWriteOncePod restricts it to a single Pod.",
            "Two settings cause surprises. reclaimPolicy Delete removes the disk when the PVC is deleted; use Retain for data you cannot lose. volumeBindingMode WaitForFirstConsumer delays provisioning until the Pod is scheduled, so a zonal disk is created in the same zone as the Pod."
          ],
          code: {
            lang: "yaml",
            src: [
              "apiVersion: storage.k8s.io/v1",
              "kind: StorageClass",
              "metadata: { name: fast }",
              "provisioner: ebs.csi.aws.com     # on kind use rancher.io/local-path",
              "parameters: { type: gp3 }",
              "reclaimPolicy: Retain",
              "volumeBindingMode: WaitForFirstConsumer",
              "allowVolumeExpansion: true"
            ]
          }
        },
        {
          h: "StatefulSets for stateful workloads",
          p: [
            "A StatefulSet gives Pods stable names (db-0, db-1), stable DNS through a headless Service (db-0.db.ns.svc.cluster.local), and one PVC per Pod from volumeClaimTemplates. If db-1 is rescheduled, it reattaches the same volume.",
            "Deleting a StatefulSet or scaling it down does not delete its PVCs by default, which protects data but leaves orphans to clean up. Running databases on Kubernetes is reasonable with a mature operator, but a managed database is often the better call when the team lacks deep operational experience."
          ]
        }
      ],
      cheats: [
        ["ClusterIP", "Default Service type; stable internal virtual IP"],
        ["LoadBalancer", "Service that provisions a cloud load balancer"],
        ["svc.ns.svc.cluster.local", "Fully qualified in-cluster Service DNS name"],
        ["kubectl get endpointslices -l kubernetes.io/service-name=web", "See which Pod IPs back a Service"],
        ["kubectl port-forward svc/web 8080:80", "Tunnel local port to a Service for testing"],
        ["HTTPRoute", "Gateway API object app teams use to route traffic"],
        ["NetworkPolicy podSelector: {}", "Select every Pod in the namespace"],
        ["ReadWriteOnce", "Volume mountable read-write by one node"],
        ["WaitForFirstConsumer", "Provision the volume after scheduling, in the Pod's zone"],
        ["reclaimPolicy: Retain", "Keep the disk when the PVC is deleted"],
        ["kubectl get pvc,pv", "Check claims and whether they are Bound"],
        ["volumeClaimTemplates", "StatefulSet field that creates one PVC per replica"]
      ],
      lab: {
        goal: "On kind, prove Service DNS works, enforce a default-deny NetworkPolicy with Calico, and show that a StatefulSet Pod keeps its data after deletion.",
        steps: [
          "Create a kind cluster without the default CNI: write kind.yaml with networking.disableDefaultCNI: true and podSubnet: 192.168.0.0/16, then kind create cluster --name net --config kind.yaml.",
          "Install Calico with kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.29.1/manifests/calico.yaml (use the current release from the Calico docs) and wait until kubectl get pods -n kube-system shows calico-node Running.",
          "Create a namespace and app: kubectl create ns shop; kubectl -n shop create deploy api --image=nginx; kubectl -n shop expose deploy api --port 80.",
          "Test DNS and reachability: kubectl -n shop run t --rm -it --image=busybox -- wget -qO- -T 3 http://api.shop.svc.cluster.local should return HTML.",
          "Apply a default-deny ingress policy (podSelector: {} with policyTypes: [Ingress]) in shop and rerun the wget; it should now time out.",
          "Add a policy allowing ingress to app=api from Pods labeled role=client, then rerun with kubectl -n shop run t --rm -it --labels=role=client --image=busybox -- wget -qO- -T 3 http://api and confirm it works.",
          "Create a headless Service and a 1-replica StatefulSet using busybox with a volumeClaimTemplate (kind's default local-path StorageClass), write a file with kubectl exec db-0 -- sh -c 'date > /data/f', delete db-0, and cat the file after it returns."
        ],
        check: "The unlabeled client is blocked while the role=client Pod succeeds, kubectl get pvc shows data-db-0 Bound, and the file written before deleting db-0 is still there afterward."
      },
      interview: [
        {
          q: "How does traffic get from a client to a Pod through a Service?",
          a: "The client resolves the Service name through CoreDNS and gets the ClusterIP. That IP is virtual; kube-proxy on the client's node has programmed iptables, IPVS or nftables rules, or Cilium has eBPF maps, that DNAT the packet to one of the ready Pod IPs listed in the EndpointSlices. The CNI then routes the packet to the target node and Pod. For external traffic a LoadBalancer or Ingress or Gateway sits in front and forwards to node ports or directly to Pod IPs depending on the controller."
        },
        {
          q: "Ingress or Gateway API: which would you choose for a new platform?",
          a: "For a new platform I would choose Gateway API. It has a role-oriented model where the platform team owns Gateways and TLS while app teams attach HTTPRoutes, and features like weighted traffic splitting and header matching are part of the spec rather than annotations. Most major controllers support it now. Ingress is still fine for simple setups and is everywhere in existing charts, so a migration can be gradual. The trade-off is slightly more objects and some feature variance between implementations."
        },
        {
          q: "You applied a NetworkPolicy and now nothing in the namespace can resolve DNS. Why?",
          a: "The policy probably includes Egress in policyTypes, which makes all egress from selected Pods denied unless allowed, and DNS to CoreDNS in kube-system is egress. The fix is an explicit egress rule allowing UDP and TCP port 53 to the kube-dns Pods, selected with a namespaceSelector on kube-system and a podSelector on k8s-app: kube-dns. I would add this as part of the namespace baseline so every default-deny comes with a DNS allow."
        },
        {
          q: "A StatefulSet Pod is stuck Pending after a node failure in a multi-zone cluster. What might be wrong?",
          a: "Its PVC is bound to a zonal disk, such as EBS, in the zone that lost the node, and there is no healthy node with capacity in that zone. The scheduler honors the volume's node affinity, so it cannot move the Pod to another zone. Fixes include making sure each zone has spare capacity or an autoscaler node group per zone, and using replication at the application layer so losing one replica is fine. WaitForFirstConsumer helps at creation time but does not let a volume move zones later."
        },
        {
          q: "What does the CNI plugin choice affect?",
          a: "It decides how Pod IPs are assigned and routed, whether NetworkPolicies are enforced, and what observability you get. An overlay such as VXLAN is easy and saves VPC IPs but adds encapsulation overhead. Native routing like the AWS VPC CNI gives Pods VPC IPs, which simplifies security groups and debugging but consumes subnet space fast. Cilium adds eBPF dataplane, kube-proxy replacement, L7 policies and flow visibility with Hubble, at the cost of more complexity."
        }
      ],
      quiz: [
        {
          q: "Which Service type returns Pod IPs directly from DNS without a virtual IP?",
          options: ["NodePort", "Headless Service", "LoadBalancer", "ExternalName"],
          answer: 1,
          why: "A headless Service sets clusterIP: None, so DNS returns the Pod IPs. ExternalName returns a CNAME to an outside host; NodePort and LoadBalancer both have a ClusterIP."
        },
        {
          q: "A namespace has no NetworkPolicies. What traffic is allowed to its Pods?",
          options: ["None", "Only traffic from the same namespace", "Only traffic through Ingress", "All traffic"],
          answer: 3,
          why: "Kubernetes is allow-all by default. Restrictions only apply to Pods selected by at least one policy, and only if the CNI enforces policies."
        },
        {
          q: "Why use volumeBindingMode: WaitForFirstConsumer?",
          options: ["So the volume is created in the zone where the Pod gets scheduled", "To make volumes ReadWriteMany", "To delay Pod startup until a backup completes", "To retain the disk after deletion"],
          answer: 0,
          why: "Delaying provisioning until scheduling lets the disk be created in the Pod's zone, avoiding a zonal disk the Pod can never reach. Retention is reclaimPolicy; access mode is set on the PVC."
        },
        {
          q: "Which component keeps Service ClusterIP routing rules up to date on each node in a default setup?",
          options: ["CoreDNS", "kube-scheduler", "kube-proxy", "etcd"],
          answer: 2,
          why: "kube-proxy watches Services and EndpointSlices and programs iptables, IPVS or nftables rules. CoreDNS only resolves names; it does not forward packets."
        }
      ]
    },
    {
      id: "k8s-production",
      title: "Running Kubernetes in production",
      mins: 150,
      summary: "You will be able to size workloads with requests and limits, write probes that help rather than hurt, and configure autoscaling at both Pod and node level. You will also lock down access with RBAC and Pod Security, plan safe upgrades, and design for multiple teams sharing a cluster.",
      sections: [
        {
          h: "Requests, limits and QoS classes",
          p: [
            "Requests are what the scheduler reserves; a Pod is only placed on a node with enough unrequested capacity. Limits are enforced at runtime. Exceeding a CPU limit means throttling; exceeding a memory limit means the container is OOMKilled.",
            "The combination sets the QoS class. Guaranteed: every container has requests equal to limits for CPU and memory. Burstable: at least one request or limit set. BestEffort: nothing set. Under node memory pressure, the kubelet evicts BestEffort first, then Burstable Pods using most above their requests, and Guaranteed last.",
            "A widely used practice is to always set memory requests and limits, often equal, and set CPU requests but think hard before setting CPU limits. CPU limits can cause throttling and latency spikes even when the node has idle CPU. Base numbers on observed usage, not guesses, and enforce defaults per namespace with LimitRange and ResourceQuota."
          ],
          code: {
            lang: "yaml",
            src: [
              "resources:",
              "  requests: { cpu: 250m, memory: 256Mi }   # scheduler reserves this",
              "  limits:   { memory: 256Mi }              # OOMKill above this; no CPU limit"
            ]
          }
        },
        {
          h: "Probes that protect you instead of hurting you",
          p: [
            "Readiness decides whether a Pod receives Service traffic. Liveness decides whether the kubelet restarts the container. Startup holds off the other two until a slow app has booted.",
            "The classic mistake is a liveness probe that checks a downstream dependency like the database. When the database blips, every Pod restarts at once and turns a small incident into an outage. Liveness should answer only one question: is this process wedged? Readiness can be stricter, but even there think about whether failing readiness on every Pod at once helps anyone.",
            "Pair readiness with graceful shutdown. On termination, the Pod is removed from endpoints while SIGTERM is sent, and these race. A short preStop sleep plus handling SIGTERM and draining in-flight requests within terminationGracePeriodSeconds avoids 502s during rollouts."
          ],
          code: {
            lang: "yaml",
            src: [
              "startupProbe:",
              "  httpGet: { path: /healthz, port: 8080 }",
              "  failureThreshold: 30     # up to 30 x 5s = 150s to boot",
              "  periodSeconds: 5",
              "livenessProbe:",
              "  httpGet: { path: /healthz, port: 8080 }   # process only, no dependencies",
              "  periodSeconds: 10",
              "readinessProbe:",
              "  httpGet: { path: /ready, port: 8080 }",
              "  periodSeconds: 5",
              "lifecycle:",
              "  preStop: { sleep: { seconds: 5 } }       # let endpoints update first"
            ]
          }
        },
        {
          h: "Autoscaling at three levels",
          p: [
            "The HorizontalPodAutoscaler changes replica count based on metrics: CPU or memory utilization relative to requests (via metrics-server), or custom and external metrics such as queue depth through an adapter or KEDA. Because utilization is a percentage of requests, wrong requests mean wrong scaling.",
            "The VerticalPodAutoscaler recommends or sets requests based on history. Do not let VPA and HPA both act on CPU for the same workload; they fight. A common pattern is VPA in recommendation mode to inform sizing, with HPA doing the scaling. In-place Pod resize is now available in recent releases and reduces the restart cost of vertical changes.",
            "Node autoscaling adds capacity when Pods are Pending. Cluster Autoscaler scales predefined node groups. Karpenter, common on AWS, looks at pending Pods and launches right-sized instances directly, and consolidates underused nodes. Both rely on accurate requests, and both evict Pods when removing nodes, which is where PodDisruptionBudgets come in."
          ]
        },
        {
          h: "PodDisruptionBudgets and voluntary disruptions",
          p: [
            "A PodDisruptionBudget limits how many Pods of an app can be down at once due to voluntary disruptions: node drains, upgrades, and autoscaler consolidation. It does not protect against node crashes.",
            "Set minAvailable or maxUnavailable based on what the service can tolerate. Watch for budgets that can never be satisfied, such as minAvailable: 1 on a single-replica Deployment, which blocks drains forever and stalls cluster upgrades. Combine PDBs with topologySpreadConstraints so replicas spread across zones and nodes."
          ]
        },
        {
          h: "RBAC, service accounts and Pod Security",
          p: [
            "RBAC grants verbs on resources. A Role is namespaced; a ClusterRole is cluster-wide or reusable. A RoleBinding or ClusterRoleBinding attaches it to users, groups or ServiceAccounts. Grant the least you need, avoid wildcards, and audit with kubectl auth can-i.",
            "Each Pod runs as a ServiceAccount. Modern clusters issue short-lived projected tokens bound to the Pod. Set automountServiceAccountToken: false for Pods that never call the API. For cloud access, use workload identity (EKS Pod Identity or IRSA, GKE Workload Identity) instead of static keys.",
            "Pod Security Admission enforces the Pod Security Standards per namespace with labels: privileged, baseline or restricted. Restricted requires non-root, no privilege escalation, dropped capabilities and a seccomp profile. For custom rules like allowed registries or required labels, use a policy engine such as Kyverno, Gatekeeper, or built-in ValidatingAdmissionPolicy."
          ],
          code: {
            lang: "bash",
            src: [
              "# Enforce restricted Pod Security on a namespace",
              "kubectl label ns shop pod-security.kubernetes.io/enforce=restricted",
              "# Read-only role for one ServiceAccount",
              "kubectl -n shop create role pod-reader --verb=get,list,watch --resource=pods",
              "kubectl -n shop create rolebinding ci-read --role=pod-reader --serviceaccount=shop:ci",
              "kubectl auth can-i delete pods -n shop --as=system:serviceaccount:shop:ci   # no"
            ]
          }
        },
        {
          h: "Upgrades and multi-tenancy",
          p: [
            "Kubernetes ships a minor release roughly every four months and supports about the last three. Upgrade often so you never face a multi-version jump. Upgrade the control plane first, one minor version at a time, then nodes; kubelets may lag the API server but never lead it.",
            "Before upgrading, check for removed APIs with a tool such as pluto or kubent, read the changelog, and update add-ons like the CNI, CoreDNS and ingress controllers. Roll nodes with surge or blue-green node groups, relying on PDBs to keep services up. Test in a staging cluster first.",
            "For multi-tenancy, soft isolation means namespace per team with RBAC, ResourceQuota, LimitRange, NetworkPolicies and Pod Security. That suits teams in one company. Hard isolation for untrusted tenants means separate clusters, virtual clusters like vcluster, or sandboxed runtimes like gVisor, because the kernel and control plane are shared."
          ]
        }
      ],
      cheats: [
        ["requests", "What the scheduler reserves; basis for HPA utilization"],
        ["limits", "Runtime cap: CPU throttles, memory OOMKills"],
        ["Guaranteed QoS", "Requests equal limits for all containers; evicted last"],
        ["readinessProbe", "Fails: removed from Service endpoints, not restarted"],
        ["livenessProbe", "Fails: container restarted; keep it dependency-free"],
        ["kubectl autoscale deploy web --cpu-percent=70 --min=2 --max=10", "Create an HPA quickly"],
        ["kubectl top pods", "Live CPU and memory (needs metrics-server)"],
        ["PodDisruptionBudget", "Caps voluntary disruptions like drains"],
        ["kubectl drain NODE --ignore-daemonsets --delete-emptydir-data", "Evict Pods before node maintenance"],
        ["kubectl auth can-i VERB RESOURCE --as=USER", "Test RBAC permissions"],
        ["pod-security.kubernetes.io/enforce=restricted", "Namespace label for strictest Pod Security"],
        ["Karpenter", "Node autoscaler that provisions right-sized instances from pending Pods"]
      ],
      lab: {
        goal: "On kind or minikube, see an OOMKill, scale a Deployment with an HPA under load, block a drain with a PDB, and enforce restricted Pod Security.",
        steps: [
          "Start a cluster with metrics: minikube start then minikube addons enable metrics-server (on kind, install metrics-server and add --kubelet-insecure-tls to its args).",
          "Trigger an OOMKill: apply a Pod named hog using image polinux/stress with command [stress, --vm, '1', --vm-bytes, 128M, --vm-hang, '1'] and resources.limits.memory: 64Mi, then kubectl describe pod hog and look for Reason: OOMKilled.",
          "Deploy a CPU-bound app: kubectl create deploy php --image=registry.k8s.io/hpa-example, kubectl set resources deploy php --requests=cpu=200m, kubectl expose deploy php --port 80.",
          "Create the HPA with kubectl autoscale deploy php --cpu-percent=50 --min=1 --max=5, then generate load with kubectl run load --image=busybox -- sh -c 'while true; do wget -q -O- http://php; done' and watch kubectl get hpa -w.",
          "Create a PDB: kubectl create pdb php-pdb --selector=app=php --min-available=1, scale php to 1, and on a multi-node cluster run kubectl drain on its node to see the eviction refused.",
          "Label a namespace with pod-security.kubernetes.io/enforce=restricted and try kubectl -n that-ns run root --image=nginx; read the rejection listing the violated controls."
        ],
        check: "describe shows OOMKilled with exit code 137, the HPA scales php above 1 replica under load and back down after the load Pod is deleted, the drain reports it cannot evict due to the disruption budget, and the plain nginx Pod is rejected by Pod Security."
      },
      interview: [
        {
          q: "How do you set requests and limits for a new service?",
          a: "I start with a load test or production-like traffic and measure real CPU and memory usage, then set requests near steady-state usage at a high percentile with some headroom. For memory I set a limit, often equal to the request, so a leak gets OOMKilled predictably instead of pressuring the node. For CPU I usually set requests and skip the limit or keep it generous, because CPU limits cause throttling and tail latency even on idle nodes. Then I watch VPA recommendations and dashboards and adjust, and use LimitRange defaults so nothing ships as BestEffort."
        },
        {
          q: "Readiness versus liveness: what goes wrong if you mix them up?",
          a: "Readiness controls traffic; liveness controls restarts. If a liveness probe checks dependencies like the database, a database hiccup makes every Pod fail liveness and restart together, causing a full outage and a thundering herd on recovery. If you have no readiness probe, Pods get traffic before they can serve and you see errors during every rollout. Liveness should be a cheap check that the process is responsive, readiness checks it can serve, and a startup probe covers slow boot so liveness does not kill it early."
        },
        {
          q: "Cluster Autoscaler or Karpenter?",
          a: "Cluster Autoscaler scales predefined node groups up and down; it is provider-neutral and mature but slower and constrained by the instance types in each group. Karpenter watches pending Pods and launches instances that fit them directly, choosing from many types, mixing spot and on-demand, and consolidating underused nodes. On AWS I would usually pick Karpenter for faster scaling and better bin packing. The trade-offs are more churn from consolidation, so you need good PDBs and disruption settings, and it is most mature on AWS."
        },
        {
          q: "Your cluster upgrade is stuck draining a node. What do you check?",
          a: "Most often a PodDisruptionBudget cannot be satisfied, for example minAvailable equals the replica count or a single-replica app with minAvailable 1. I check kubectl get pdb -A for ALLOWED DISRUPTIONS 0 and work with the owner to add replicas or relax the budget. Other causes are Pods with local storage, Pods not managed by a controller, or Pods stuck terminating because of finalizers or long grace periods. The long-term fix is a policy that PDBs must leave at least one disruption allowed."
        },
        {
          q: "How would you let 20 teams share one cluster safely?",
          a: "Namespace per team or per app, created through a self-service template that sets RBAC bindings to the team's group, ResourceQuota and LimitRange, default-deny NetworkPolicies with a DNS allow, and Pod Security restricted. A policy engine like Kyverno enforces image registries, required labels and resource requests. Workload identity gives each app its own cloud permissions. This is soft multi-tenancy suited to teams who trust each other; for untrusted tenants or strict compliance I would use separate clusters or virtual clusters because the kernel and control plane are shared."
        }
      ],
      quiz: [
        {
          q: "A container exceeds its memory limit. What happens?",
          options: ["It is throttled", "It is OOMKilled", "It is moved to another node", "Nothing until the node runs out"],
          answer: 1,
          why: "Memory is not compressible, so exceeding the limit kills the container. CPU over the limit is throttled; Pods are not live-migrated between nodes."
        },
        {
          q: "Which probe failing causes a Pod to be removed from Service endpoints without a restart?",
          options: ["livenessProbe", "startupProbe", "readinessProbe", "preStop hook"],
          answer: 2,
          why: "Failing readiness only removes the Pod from load balancing. Liveness failure restarts the container; startup failure also leads to a restart; preStop is a hook, not a probe."
        },
        {
          q: "What does a PodDisruptionBudget protect against?",
          options: ["Voluntary disruptions such as node drains", "Node hardware failures", "OOMKills", "Image pull failures"],
          answer: 0,
          why: "PDBs are honored by the eviction API used in drains, upgrades and autoscaler consolidation. They cannot prevent involuntary failures like a node crash or an OOMKill."
        },
        {
          q: "The HPA targets 70% CPU utilization. Utilization is measured relative to what?",
          options: ["The node's total CPU", "The CPU limit", "The cluster's free CPU", "The Pod's CPU request"],
          answer: 3,
          why: "Resource utilization in the HPA is a percentage of requests. That is why missing or wrong requests break CPU-based autoscaling."
        }
      ]
    },
    {
      id: "helm-kustomize",
      title: "Packaging with Helm and Kustomize",
      mins: 90,
      summary: "You will be able to build and install a Helm chart, manage releases with upgrade and rollback, and write Kustomize overlays for multiple environments. You will be able to argue clearly when each tool fits and how teams combine them.",
      sections: [
        {
          h: "Why packaging tools exist",
          p: [
            "Raw YAML works for one app in one environment. Add dev, staging and prod, each with different replicas, images and hostnames, and you get copy-pasted files that drift. Packaging tools let you describe the app once and vary the parts that differ.",
            "Helm uses templates and values: a parameterized package you install as a release. Kustomize uses patches: plain YAML bases with overlays layered on top, no templating language. Both produce ordinary manifests in the end, and you can always render them to see exactly what will be applied."
          ]
        },
        {
          h: "Helm charts, values and templates",
          p: [
            "A chart is a directory with Chart.yaml (name, version, appVersion, dependencies), values.yaml (defaults), and templates/ (Go templates that render to manifests). The chart version tracks the packaging; appVersion tracks the software inside.",
            "Users override values with -f my-values.yaml or --set key=value; later files win. Keep values flat and documented, provide sane defaults, and add a values.schema.json so bad input fails early. Template helpers in _helpers.tpl keep names and labels consistent.",
            "Charts are distributed through repositories or, increasingly, as OCI artifacts in a container registry, for example helm push to an OCI registry and helm install from an oci:// reference."
          ],
          code: {
            lang: "yaml",
            src: [
              "# templates/deployment.yaml (excerpt)",
              "apiVersion: apps/v1",
              "kind: Deployment",
              "metadata:",
              "  name: {{ include \"web.fullname\" . }}",
              "  labels: {{- include \"web.labels\" . | nindent 4 }}",
              "spec:",
              "  replicas: {{ .Values.replicaCount }}",
              "  template:",
              "    spec:",
              "      containers:",
              "        - name: web",
              "          image: \"{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}\"",
              "          {{- with .Values.resources }}",
              "          resources: {{- toYaml . | nindent 12 }}",
              "          {{- end }}"
            ]
          }
        },
        {
          h: "Releases, upgrades and rollbacks",
          p: [
            "helm install creates a release, a named instance of a chart in a namespace. Helm 3 stores each revision as a Secret in that namespace, so there is no server-side Tiller. helm upgrade renders the new version and applies a three-way merge between the old manifest, the new manifest and live state.",
            "helm rollback re-applies a previous revision's manifests. It does not undo database migrations or other external side effects, so pair rollbacks with backward-compatible schema changes. Use helm upgrade --install for idempotent CI, and --atomic or --rollback-on-failure style flags with --wait so a failed upgrade reverts automatically.",
            "Hooks (pre-install, pre-upgrade, post-upgrade) run Jobs at lifecycle points, often for migrations. They are handy but harder to observe and are handled differently by Argo CD, so keep them simple."
          ],
          code: {
            lang: "bash",
            src: [
              "helm create web                                # scaffold a chart",
              "helm lint web && helm template web ./web -f values-prod.yaml   # render locally",
              "helm upgrade --install web ./web -n web --create-namespace \\",
              "  -f values-prod.yaml --set image.tag=1.4.2 --wait --atomic",
              "helm history web -n web",
              "helm rollback web 3 -n web                     # back to revision 3",
              "helm get values web -n web                     # what was actually set"
            ]
          }
        },
        {
          h: "Kustomize bases and overlays",
          p: [
            "Kustomize is built into kubectl with kubectl apply -k. A base holds the common manifests plus a kustomization.yaml listing them. Each overlay references the base and adds patches, image tag changes, replica counts, name prefixes, labels and generated ConfigMaps.",
            "configMapGenerator appends a content hash to the ConfigMap name and rewrites references, so changing config triggers a rolling restart automatically. Strategic merge patches and JSON 6902 patches cover most edits without any templating.",
            "Kustomize stays readable because every file is valid Kubernetes YAML. The cost is that it cannot express logic like loops or conditionals, which is intentional."
          ],
          code: {
            lang: "yaml",
            src: [
              "# overlays/prod/kustomization.yaml",
              "apiVersion: kustomize.config.k8s.io/v1beta1",
              "kind: Kustomization",
              "namespace: web-prod",
              "resources:",
              "  - ../../base",
              "images:",
              "  - name: nginx",
              "    newTag: 1.27.3",
              "replicas:",
              "  - name: web",
              "    count: 5",
              "patches:",
              "  - path: resources-patch.yaml",
              "configMapGenerator:",
              "  - name: web-config",
              "    literals: [LOG_LEVEL=warn]"
            ]
          }
        },
        {
          h: "When to use which, and combining them",
          p: [
            "Use Helm when you distribute software for others to install with many options, or consume third-party software, which is almost always published as a chart. Its release tracking and rollback are useful too. The downside is templated YAML that is hard to read and review.",
            "Use Kustomize for your own services across environments, where the differences are small and you want reviewers to see plain YAML diffs. Many teams combine them: install vendor charts with Helm values, and manage in-house apps with Kustomize. Kustomize can also inflate a Helm chart and patch the output when a chart lacks a value you need.",
            "Whatever you choose, render in CI (helm template or kustomize build), validate with kubeconform, and run policy checks before anything reaches the cluster."
          ]
        }
      ],
      cheats: [
        ["helm upgrade --install REL CHART -f values.yaml", "Idempotent install or upgrade"],
        ["helm template REL CHART", "Render manifests locally without installing"],
        ["helm rollback REL REV", "Re-apply a previous revision"],
        ["helm history REL", "List revisions and their status"],
        ["helm dependency update", "Fetch subcharts listed in Chart.yaml"],
        ["values.schema.json", "JSON Schema that validates chart values"],
        ["kubectl apply -k overlays/prod", "Build and apply a Kustomize overlay"],
        ["kubectl kustomize overlays/prod", "Render an overlay to stdout"],
        ["configMapGenerator", "Hash-suffixed ConfigMap that rolls Pods on change"],
        ["images: newTag", "Kustomize way to pin image tags per overlay"]
      ],
      lab: {
        goal: "Package the same nginx app as a Helm chart and as Kustomize base plus dev and prod overlays, deploy both to kind, and practice a Helm rollback.",
        steps: [
          "Create a cluster with kind create cluster --name pkg and install Helm 3 (brew install helm or the official script).",
          "Run helm create web, set image.repository to nginx in web/values.yaml, then helm lint web and helm template web ./web | less to inspect the output.",
          "Install it: helm upgrade --install web ./web -n web --create-namespace --wait, then helm list -n web.",
          "Upgrade with a bad tag: helm upgrade web ./web -n web --set image.tag=nope --wait --timeout 60s; check helm history web -n web, then helm rollback web 1 -n web.",
          "Build a Kustomize layout: base/ with deployment.yaml, service.yaml and kustomization.yaml; overlays/dev and overlays/prod changing namespace, replicas and image tag.",
          "Render and compare: diff the output of kubectl kustomize overlays/dev and kubectl kustomize overlays/prod, then kubectl create ns web-prod and kubectl apply -k overlays/prod.",
          "Change a literal in the prod configMapGenerator, re-apply, and watch kubectl get pods -n web-prod -w roll the Deployment."
        ],
        check: "helm history shows the failed revision followed by a rollback revision with Pods Running, the dev and prod renders differ only in the intended fields, and editing generated config produces a new hash-suffixed ConfigMap and a rollout."
      },
      interview: [
        {
          q: "Helm or Kustomize for a company with 50 in-house microservices?",
          a: "For in-house services I lean toward a shared approach that keeps per-service config small. One good option is a single internal Helm chart that every service uses with its own values file, which standardizes probes, labels and resources. Another is Kustomize bases with environment overlays, which reviewers find easier to read. The key is avoiding 50 bespoke charts that drift. I would still use Helm for third-party software since that is how it ships, and render everything in CI to review the final YAML."
        },
        {
          q: "What does helm rollback actually do, and what can it not undo?",
          a: "It takes the stored manifests from an earlier revision and applies them as a new revision, so history moves forward rather than being rewritten. It restores Kubernetes objects such as Deployments and ConfigMaps. It cannot undo external side effects: database migrations from hooks, data written by the new version, or changes in other systems. That is why schema changes should be expand-and-contract and backward compatible, so the old version still runs against the new schema."
        },
        {
          q: "How do you keep secrets out of Helm values files in Git?",
          a: "Values files should reference secrets, not contain them. Options include External Secrets Operator pulling from a cloud secret manager, Sealed Secrets where only the cluster can decrypt, or SOPS-encrypted values with helm-secrets. My preference is External Secrets because rotation and audit stay in the secret manager and Git only holds references. Passing secrets with --set in CI also works but they end up in the release Secret and CI logs if you are careless."
        },
        {
          q: "Why does Kustomize add a hash suffix to generated ConfigMaps?",
          a: "Pods do not restart when a ConfigMap they reference by env var changes, so config updates can silently not apply. With a hash suffix, any content change produces a new name, Kustomize rewrites the reference in the Deployment, and the changed Pod template triggers a rolling update. It also makes rollbacks consistent because the old ConfigMap name maps to the old content. The cost is old ConfigMaps piling up unless pruned, which GitOps tools handle."
        }
      ],
      quiz: [
        {
          q: "Where does Helm 3 store release history by default?",
          options: ["In Tiller", "In a local file on the user's laptop", "In a ConfigMap in kube-system", "In Secrets in the release namespace"],
          answer: 3,
          why: "Helm 3 removed Tiller and stores each release revision as a Secret in the release's namespace by default."
        },
        {
          q: "Which command renders a Helm chart locally without touching the cluster?",
          options: ["helm template", "helm install --force", "helm get manifest", "helm status"],
          answer: 0,
          why: "helm template renders manifests to stdout. helm get manifest reads from an existing release in the cluster, and status reports on a release."
        },
        {
          q: "What is a core design choice of Kustomize?",
          options: ["It uses Go templates like Helm", "It requires a server-side component", "It patches plain YAML instead of templating", "It only works with Helm charts"],
          answer: 2,
          why: "Kustomize avoids templating; bases and overlays are valid Kubernetes YAML combined with patches and transformers. It runs client-side and is built into kubectl."
        },
        {
          q: "A helm rollback is run after a release that also ran a destructive database migration hook. What happens to the database?",
          options: ["It is restored automatically", "It is unchanged by the rollback", "Helm reverses the migration SQL", "The rollback fails until the database is restored"],
          answer: 1,
          why: "Rollback only re-applies Kubernetes manifests. External side effects such as migrations stay in place, which is why migrations should be backward compatible."
        }
      ]
    },
    {
      id: "gitops-argocd",
      title: "GitOps with Argo CD",
      mins: 120,
      summary: "You will be able to explain GitOps principles and set up Argo CD to deploy apps from Git with automated sync, pruning and self-heal. You will design repo layouts for multiple environments and clusters, handle secrets safely, and compare Argo CD with Flux.",
      sections: [
        {
          h: "GitOps principles",
          p: [
            "GitOps means the desired state of your system lives in Git, and an agent in the cluster continuously pulls that state and reconciles the cluster toward it. It is the Kubernetes reconciliation loop applied one level up.",
            "The OpenGitOps principles are: declarative, versioned and immutable, pulled automatically, and continuously reconciled. In practice you get an audit trail and review for every change, easy rollback by reverting a commit, drift detection, and no CI system holding cluster-admin credentials.",
            "The split that matters: CI builds, tests and publishes an image, then updates a tag in the config repo. CD is the GitOps agent noticing that commit and applying it. CI never runs kubectl against production."
          ]
        },
        {
          h: "Argo CD architecture and the Application object",
          p: [
            "Argo CD runs in the cluster. The repo server clones Git and renders manifests (plain YAML, Helm, Kustomize, or plugins). The application controller compares rendered manifests to live state and syncs. The API server and UI provide access with SSO and RBAC. Argo CD can manage the cluster it runs in and also remote clusters.",
            "An Application is a custom resource that says: take this path at this revision from this repo, and deploy it to this cluster and namespace. Its status shows sync state (Synced or OutOfSync) and health (Healthy, Progressing, Degraded). An AppProject restricts which repos, clusters, namespaces and resource kinds a group of Applications may use, which is your tenancy boundary."
          ],
          code: {
            lang: "yaml",
            src: [
              "apiVersion: argoproj.io/v1alpha1",
              "kind: Application",
              "metadata: { name: web-prod, namespace: argocd }",
              "spec:",
              "  project: team-web",
              "  source:",
              "    repoURL: https://github.com/example/deploy-config.git",
              "    targetRevision: main",
              "    path: apps/web/overlays/prod",
              "  destination:",
              "    server: https://kubernetes.default.svc",
              "    namespace: web-prod",
              "  syncPolicy:",
              "    automated: { prune: true, selfHeal: true }",
              "    syncOptions: [CreateNamespace=true, ServerSideApply=true]",
              "    retry: { limit: 5, backoff: { duration: 10s, factor: 2 } }"
            ]
          }
        },
        {
          h: "Sync policies, waves and health",
          p: [
            "Manual sync means Argo CD shows drift but waits for a human. Automated sync applies new commits on its own. prune deletes resources removed from Git; without it they linger. selfHeal reverts manual changes made with kubectl, which enforces Git as the only way in.",
            "Sync waves and hooks order resources: lower argocd.argoproj.io/sync-wave values apply first, and each wave must be healthy before the next. PreSync hooks can run migrations. Health checks are built in for common kinds and can be customized for CRDs.",
            "Expect some noise: fields mutated by controllers, like an HPA changing replicas, show as drift. Remove replicas from the Deployment when an HPA manages it, or use ignoreDifferences."
          ]
        },
        {
          h: "Scaling out: app-of-apps and ApplicationSets",
          p: [
            "App-of-apps is one parent Application pointing at a folder of child Application manifests. Bootstrapping a cluster becomes one apply, and adding an app is a commit.",
            "ApplicationSets generate Applications from a template plus generators: a list, every cluster registered in Argo CD, every directory in a Git path, pull requests for preview environments, or a matrix of these. One ApplicationSet can deploy a platform add-on to 40 clusters, or every service folder to every environment.",
            "Be careful with deletion. Removing an entry from a generator deletes the generated Application and, with pruning, its resources. Use the preserveResourcesOnDeletion option or sync policies that limit deletion when the blast radius is large."
          ],
          code: {
            lang: "yaml",
            src: [
              "apiVersion: argoproj.io/v1alpha1",
              "kind: ApplicationSet",
              "metadata: { name: services, namespace: argocd }",
              "spec:",
              "  goTemplate: true",
              "  generators:",
              "    - git:",
              "        repoURL: https://github.com/example/deploy-config.git",
              "        revision: main",
              "        directories: [{ path: apps/*/overlays/staging }]",
              "  template:",
              "    metadata: { name: '{{index .path.segments 1}}-staging' }",
              "    spec:",
              "      project: default",
              "      source: { repoURL: https://github.com/example/deploy-config.git, targetRevision: main, path: '{{.path.path}}' }",
              "      destination: { server: https://kubernetes.default.svc, namespace: '{{index .path.segments 1}}-staging' }",
              "      syncPolicy: { automated: { prune: true, selfHeal: true } }"
            ]
          }
        },
        {
          h: "Promotion between environments",
          p: [
            "Prefer folders per environment on one branch (overlays/dev, overlays/staging, overlays/prod) over long-lived branches per environment. Branches drift and merges between them get messy; folders make the difference between environments a visible diff.",
            "Promotion is a commit that changes the image tag in the next environment's folder. CI can open that pull request automatically after staging checks pass, and a human or policy approves prod. Tools like Argo CD Image Updater or Kargo automate this flow. For gradual rollout inside an environment, add Argo Rollouts for canary or blue-green with automated analysis.",
            "Pin images by immutable tag or digest, never latest, so a sync is reproducible and a git revert truly restores the previous state."
          ]
        },
        {
          h: "Secrets in GitOps, and Flux compared",
          p: [
            "Plain Secrets cannot go in Git. Common patterns: Sealed Secrets (encrypt with the cluster's public key, commit the SealedSecret), SOPS with KMS or age keys (encrypted files that Flux decrypts natively and Argo CD decrypts via a plugin), or External Secrets Operator (commit an ExternalSecret that references a path in Vault or a cloud secret manager). External Secrets is the most common choice at scale because rotation happens outside Git.",
            "Flux is the other CNCF graduated GitOps tool. It is a set of controllers (source, kustomize, helm, notification, image automation) configured entirely through CRDs, with no built-in UI. It is modular and Kubernetes-native, with native SOPS and built-in image update automation. Argo CD offers a strong UI, SSO, multi-cluster management from one place, and ApplicationSets. Teams that want a visual control plane for many developers often pick Argo CD; teams wanting a lightweight, CLI and CRD-driven setup often pick Flux."
          ]
        }
      ],
      cheats: [
        ["Application", "Argo CD CRD: source repo, path, revision to destination cluster and namespace"],
        ["AppProject", "Limits repos, clusters, namespaces and kinds for a set of Applications"],
        ["automated: prune", "Delete live resources that were removed from Git"],
        ["automated: selfHeal", "Revert manual drift back to the Git state"],
        ["argocd.argoproj.io/sync-wave", "Annotation that orders resources during sync"],
        ["ApplicationSet", "Generates many Applications from generators and a template"],
        ["argocd app sync NAME", "Trigger a sync from the CLI"],
        ["argocd app diff NAME", "Show differences between Git and live"],
        ["ignoreDifferences", "Skip fields managed by other controllers, such as HPA replicas"],
        ["External Secrets Operator", "Syncs secrets from a manager into Kubernetes Secrets"],
        ["Flux Kustomization", "Flux CRD that applies a path from a GitRepository source"]
      ],
      lab: {
        goal: "Install Argo CD on kind, deploy an app from your own Git repo with automated sync, prove self-heal and prune, and roll back by reverting a commit.",
        steps: [
          "Create a cluster and install Argo CD: kind create cluster --name gitops; kubectl create ns argocd; kubectl apply -n argocd --server-side -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml.",
          "Get the admin password with kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d, then kubectl -n argocd port-forward svc/argocd-server 8080:443 and log in at https://localhost:8080.",
          "Push a public GitHub repo containing the Kustomize base and overlays from the previous lesson, and write an Application pointing at overlays/dev with automated prune and selfHeal plus CreateNamespace=true.",
          "kubectl apply -f app.yaml and watch the app reach Synced and Healthy in the UI or with argocd app get web-dev after argocd login localhost:8080 --insecure.",
          "Test self-heal: kubectl -n web-dev scale deploy web --replicas=0 and watch Argo CD restore the replica count from Git within moments.",
          "Test prune and rollback: delete service.yaml from the overlay resources, commit and push, confirm the Service disappears; then git revert HEAD, push, and confirm it returns.",
          "Change the image tag in Git and observe a rolling update triggered only by the commit, with no kubectl from your side."
        ],
        check: "The manually scaled Deployment returns to its Git replica count, the Service is removed and restored by commits alone, and argocd app history web-dev lists a revision for each commit you made."
      },
      interview: [
        {
          q: "What is GitOps and how is it different from running kubectl apply in CI?",
          a: "GitOps keeps desired state in Git and uses an agent inside the cluster that pulls and continuously reconciles. With push-based CI, the pipeline needs cluster credentials and applies once, so any later drift goes unnoticed. With GitOps, credentials stay in the cluster, every change is a reviewed commit, drift is detected and optionally reverted, and rollback is a git revert. The trade-off is another system to run and a learning curve around repo structure, secrets and promotion."
        },
        {
          q: "How would you structure Git repos for 30 services across dev, staging and prod?",
          a: "I separate application source repos from a config repo, or a few config repos per domain, so deploy changes do not trigger app builds and access can differ. Inside the config repo I use a folder per service with a base and overlays per environment, not branches per environment. An ApplicationSet with a Git directory generator creates an Application for each service and environment. CI updates image tags in dev automatically, and promotion to staging and prod is a pull request, with prod requiring approval."
        },
        {
          q: "How do you handle secrets with Argo CD?",
          a: "Never commit plain Secrets. My default is External Secrets Operator: Git holds ExternalSecret objects that reference paths in AWS Secrets Manager or Vault, and the operator creates the Kubernetes Secret. Rotation and audit stay in the secret manager, and Argo CD only syncs references. Sealed Secrets works for smaller setups but makes rotation and multi-cluster key management harder. SOPS is good when you want encrypted values in Git, but Argo CD needs a plugin for it."
        },
        {
          q: "Argo CD shows an application permanently OutOfSync even though nothing changed. Why?",
          a: "Usually a controller or webhook mutates a field after apply. Common cases are an HPA changing replicas, a mutating webhook injecting sidecars or defaults, or fields defaulted by the API server that differ from the manifest. I use argocd app diff to find the exact field, then remove it from Git if another controller owns it, add ignoreDifferences for that path, or enable server-side apply and diffing so managed fields are compared properly."
        },
        {
          q: "Argo CD or Flux?",
          a: "Both are mature CNCF graduated projects that reconcile from Git and support Helm and Kustomize. Argo CD gives a rich UI, SSO with fine-grained RBAC, central multi-cluster management, and ApplicationSets, which suits a platform team serving many developers. Flux is a set of composable controllers driven only by CRDs, with native SOPS and image update automation, and is lighter to run per cluster. I pick based on whether developers need a visual view and self-service, and on existing team experience, rather than features alone."
        }
      ],
      quiz: [
        {
          q: "With automated sync, which option deletes live resources that were removed from Git?",
          options: ["selfHeal", "prune", "CreateNamespace", "retry"],
          answer: 1,
          why: "prune removes resources no longer in Git. selfHeal reverts manual drift on resources that still exist; the other options create namespaces and retry failed syncs."
        },
        {
          q: "What is the recommended way to represent environments in a GitOps config repo?",
          options: ["A long-lived branch per environment", "A separate cluster per commit", "Folders or overlays per environment on one branch", "Tags named after each environment"],
          answer: 2,
          why: "Folders make environment differences visible and avoid branch drift and painful merges. Promotion becomes a small, reviewable commit to the next folder."
        },
        {
          q: "What does an ApplicationSet do?",
          options: ["Generates many Applications from generators and a template", "Stores secrets for Applications", "Replaces the repo server", "Runs canary analysis"],
          answer: 0,
          why: "ApplicationSets template Applications across clusters, directories, lists or pull requests. Canary analysis is Argo Rollouts; secrets are handled by other tools."
        },
        {
          q: "In a GitOps setup, what should CI do after building and testing an image?",
          options: ["Run kubectl apply against production", "SSH to nodes and pull the image", "Edit live Deployments with kubectl set image", "Push the image and update its tag in the config repo"],
          answer: 3,
          why: "CI publishes the artifact and changes Git; the in-cluster agent applies it. Direct kubectl from CI bypasses review and would be reverted by selfHeal."
        }
      ]
    }
  ]
});
