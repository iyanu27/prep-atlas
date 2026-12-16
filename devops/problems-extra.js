// Practice problems for the extra lessons (Elastic stack logging, Kafka).
window.DEVOPS_PROBLEMS = (window.DEVOPS_PROBLEMS || []).concat([
  {
    id: "pb-x-elasticsearch-red-disk-watermark",
    type: "troubleshoot",
    diff: "M",
    title: "Elasticsearch cluster red, disk watermark hit, logs stopped arriving",
    tags: ["elasticsearch", "logging", "fluent-bit", "ilm", "disk", "kubernetes"],
    prompt: "At 02:10 the on-call engineer gets two alerts: the logging Elasticsearch cluster (3 data nodes, 1 TB disk each, running on Kubernetes with ECK) is red, and Kibana Discover shows no new logs for any service since 01:55. Fluent Bit DaemonSet pods are logging HTTP 429 and cluster_block_exception errors and their filesystem buffers are growing on every node. Disk usage on the data nodes is 96, 94 and 71 percent. A team launched a new service the previous afternoon that logs every request body at debug level. Walk through how you diagnose this, restore log ingestion, and stop it happening again.",
    hints: [
      "Two different problems can produce these symptoms: a primary shard that is unassigned (red) and indices blocked from writes (flood stage). Find out which you have, or whether it is both.",
      "Look at disk per node and shards per node before deleting anything. Why is one node at 71 percent while the others are full?",
      "Once space is freed, does the write block clear by itself in recent versions? What about logs buffered on the nodes, and what happens if those buffers fill?"
    ],
    solution: [
      {
        h: "Triage: confirm scope and protect the collectors",
        p: [
          "First establish what is broken and how much time you have. Logs are not being lost yet if Fluent Bit is buffering to disk, but node buffers are finite: check their size and the free space on the Kubernetes nodes, because a full node disk would start evicting application pods, turning a logging incident into a production one. If buffers are close to their limit, raise storage.total_limit_size only if the node has room, or accept dropping the noisiest logs first.",
          "Then get the facts from Elasticsearch. Cluster health gives the red status and unassigned shard count; _cat/allocation shows disk per node; _cat/shards filtered to non-STARTED shows which shards are unassigned and why; allocation explain gives the precise reason. In this scenario you expect two separate findings: indices with a read_only_allow_delete block on the nodes above the 95 percent flood stage, and at least one primary that cannot be assigned."
        ],
        code: {
          lang: "bash",
          src: [
            "kubectl -n logging port-forward svc/logs-es-http 9200 &",
            "PASS=$(kubectl -n logging get secret logs-es-elastic-user -o go-template='{{.data.elastic | base64decode}}')",
            "ES=\"curl -sk -u elastic:$PASS https://localhost:9200\"",
            "$ES/_cluster/health?pretty",
            "$ES/_cat/allocation?v                                   # disk.percent per node",
            "$ES/_cat/shards?v\\&h=index,shard,prirep,state,node,unassigned.reason | grep -v STARTED",
            "$ES/_cluster/allocation/explain?pretty                  # why is that primary unassigned?",
            "$ES/_all/_settings/index.blocks.*?pretty | grep -B3 read_only_allow_delete | head -40",
            "$ES/_cat/indices?v\\&s=store.size:desc | head -15        # what is eating the disk?",
            "$ES/_cluster/settings?include_defaults=true\\&pretty | grep -A4 watermark"
          ]
        }
      },
      {
        h: "Root cause",
        p: [
          "The size list shows the new service's data stream at several hundred GB after one day, because it logs request bodies at debug level. Its backing index was created with a high primary count, so its shards landed mostly on two nodes; those nodes passed the 85 percent low watermark (no new shards allocated there), then 90 percent high (Elasticsearch tried to move shards away, but the third node could not absorb them fast enough), then 95 percent flood stage, where Elasticsearch set index.blocks.read_only_allow_delete on every index with a shard on those nodes. Bulk writes to those indices now fail, Fluent Bit retries, and nothing new appears in Kibana.",
          "The red status has a related cause: ILM rolled over a data stream at 01:55 and tried to create a new backing index, but its primary could not be allocated because two nodes were above the low watermark and the third already held a replica of the same shard. Allocation explain reports the disk threshold decider for two nodes and the same shard decider for the third. Writes to that data stream fail outright. Both symptoms come from one cause: unbounded ingest with no volume control, plus skewed shard placement."
        ]
      },
      {
        h: "Fix: free space, unblock writes, recover the red index",
        p: [
          "Free space safely and in order of value. Delete or shrink the noisy data first: the debug request-body logs from the new service are the obvious candidate, so delete its oldest backing indices (never the write index of a data stream). Also check for old indices ILM failed to delete, often visible as ERROR steps in the ILM explain output. If you cannot delete, temporarily set replicas to 0 on non-critical old indices to halve their footprint, accepting reduced redundancy, or add a data node through the ECK nodeSet count or increase the volume size if the storage class supports expansion.",
          "In recent Elasticsearch versions the read-only block is removed automatically once a node drops below the high watermark, but checking is quick and removing it explicitly does no harm. Once there is room, the unassigned primary is allocated on its own; if it reached the maximum allocation retries, run a reroute with retry_failed. Watch health go from red to yellow to green and check that Fluent Bit drains its buffers: _cat/indices docs counts should rise quickly and the 429 errors should stop. Expect a burst of indexing load while the backlog drains."
        ],
        code: {
          lang: "bash",
          src: [
            "# 1. Remove the noisy service's oldest backing indices (check names first)",
            "$ES/_data_stream/logs-orders-debug-default?pretty",
            "$ES -X DELETE '/.ds-logs-orders-debug-default-2026.12.15-000001'",
            "",
            "# 2. Optional: drop replicas on old non-critical indices to reclaim space quickly",
            "$ES -X PUT '/.ds-logs-batch-*-2026.11.*/_settings' -H 'Content-Type: application/json' \\",
            "  -d '{\"index\": {\"number_of_replicas\": 0}}'",
            "",
            "# 3. Clear the flood-stage block if it is still set after usage falls below high watermark",
            "$ES -X PUT '/_all/_settings' -H 'Content-Type: application/json' \\",
            "  -d '{\"index.blocks.read_only_allow_delete\": null}'",
            "",
            "# 4. Retry allocations that hit the retry limit, then watch recovery",
            "$ES -X POST '/_cluster/reroute?retry_failed=true'",
            "watch -n5 \"$ES/_cat/health?v; $ES/_cat/allocation?v\""
          ]
        }
      },
      {
        h: "Stop the source of the volume",
        p: [
          "Recovering space without stopping the flood buys hours, not days. Drop the new service's debug logs at the collector until the team fixes their log level: a Fluent Bit grep filter that excludes level debug for that namespace, or routing its logs to a cheaper destination such as object storage. Then work with the team to set info level in production, stop logging request bodies (which is also a privacy and security risk), and add sampling for high-volume access logs.",
          "Give that service its own ILM policy with short retention and one primary shard per backing index rolled over by size, so a burst creates more evenly sized indices that spread across nodes, and set total_shards_per_node on its template if skew persists."
        ],
        code: {
          lang: "ini",
          src: [
            "# Fluent Bit: drop debug logs from the noisy namespace before they leave the node",
            "[FILTER]",
            "    Name     grep",
            "    Match    kube.var.log.containers.*_orders_*",
            "    Exclude  level ^debug$",
            "",
            "# Keep a bounded on-disk buffer so an outage does not fill node disks",
            "[OUTPUT]",
            "    Name                      es",
            "    Match                     kube.*",
            "    storage.total_limit_size  5G",
            "    Retry_Limit               no_limits"
          ]
        }
      },
      {
        h: "Prevention",
        list: [
          "Alert on disk per data node at 75 percent (warning) and 80 percent (page), well before the 85 percent low watermark, and on ILM step errors.",
          "Alert on ingest freshness: the age of the newest document per data stream, and Fluent Bit retry and buffer metrics, so you see stopped logs before the users do.",
          "Capacity plan from ingest rate times retention times (1 + replicas) with at least 30 percent headroom, reviewed monthly.",
          "Put a per-namespace ingest budget in place: alert when a namespace's bytes per day jumps, and make new services declare log volume and retention in their onboarding.",
          "Explicit index templates with known field types, one primary for small streams, and rollover by size, so shard sizes stay even.",
          "Consider Kafka between collectors and Elasticsearch for large pipelines so an indexing outage never pressures node disks, and Loki or object storage for high-volume, low-value logs."
        ],
        p: [
          "In the postmortem, the main lesson is that there was no limit anywhere between one team's logging choice and a shared cluster. Fix that with budgets, alerts and defaults rather than only adding disk."
        ]
      }
    ]
  },
  {
    id: "pb-x-kafka-consumer-lag-rebalancing",
    type: "troubleshoot",
    diff: "H",
    title: "Kafka consumer lag grows during peak while consumers keep rebalancing",
    tags: ["kafka", "consumer-lag", "kubernetes", "sre", "autoscaling", "rebalance"],
    prompt: "An order-events topic has 24 partitions and replication factor 3 on a Kafka 4.x cluster. The payments-processor consumer group runs as a Kubernetes Deployment with an HPA on CPU (6 to 30 replicas). Every evening peak (about 18:00 to 21:00) the group's total lag climbs from near zero to over 2 million records and the payments SLO (processed within 2 minutes) is breached. Consumer logs show repeated rebalances every few minutes, messages about the consumer having left the group because the poll interval was exceeded, and a few pods restarting with OOMKilled. Per-partition lag shows partition 7 far behind the others. Diagnose the problem, fix it, and describe how you would design the consumer side so it holds up at 3 times today's peak.",
    hints: [
      "Separate the symptoms: total lag growing, rebalances, one hot partition, OOM restarts. Which of these cause each other?",
      "What happens when the HPA adds consumers beyond 24, and what does every scale event do to the group?",
      "How long does one poll batch take to process at peak, and how does that compare with max.poll.interval.ms?"
    ],
    solution: [
      {
        h: "Gather evidence",
        p: [
          "Start with the group's view: per-partition current offset, log end offset, lag and owning member. Run it a few times a minute apart to see whether lag is growing everywhere or mainly on some partitions, and whether owners keep changing. Then check the brokers are healthy (no under-replicated or offline partitions, normal produce latency) so you know this is a consumer-side problem.",
          "Line up the timeline in your metrics: HPA replica count, rebalance count from consumer metrics, pod restarts and memory, batch processing time, and the latency of the downstream payment provider and database the consumer calls. In incidents like this, the picture is usually that a slower downstream at peak makes batches take longer, which leads to poll interval timeouts, then rebalances, then even less throughput."
        ],
        code: {
          lang: "bash",
          src: [
            "BS=kafka-bootstrap.kafka:9092",
            "kafka-consumer-groups.sh --bootstrap-server $BS --describe --group payments-processor",
            "kafka-consumer-groups.sh --bootstrap-server $BS --describe --group payments-processor --members --verbose",
            "kafka-topics.sh --bootstrap-server $BS --describe --under-replicated-partitions",
            "",
            "kubectl -n payments get hpa payments-processor -w",
            "kubectl -n payments get pods -l app=payments-processor \\",
            "  -o custom-columns=NAME:.metadata.name,RESTARTS:.status.containerStatuses[0].restartCount,REASON:.status.containerStatuses[0].lastState.terminated.reason",
            "kubectl -n payments logs deploy/payments-processor --since=30m | grep -Ei 'rebalanc|poll|revoked|assigned' | tail -20",
            "",
            "# PromQL: per-partition lag and its trend (kafka-exporter)",
            "# max by (partition) (kafka_consumergroup_lag{consumergroup=\"payments-processor\"})"
          ]
        }
      },
      {
        h: "Root causes: a feedback loop plus a hot partition",
        list: [
          "Slow batches: at peak the payment provider's latency rises, so a batch of 500 records (max.poll.records) processed one by one takes longer than max.poll.interval.ms. The consumer is removed from the group, its partitions are revoked, and the uncommitted part of the batch is processed again by another member, adding duplicate work.",
          "Autoscaling on the wrong signal: the HPA scales on CPU, but these consumers mostly wait on I/O, so CPU stays moderate while lag explodes. When it does scale, every new pod joining (and every scale-in) triggers a rebalance. Above 24 replicas the extra pods get no partitions at all and only add rebalances.",
          "Memory: large batches with big payloads, plus reprocessing after rebalances, push pods over their memory limit; each OOMKilled restart is another leave and join, another rebalance.",
          "Hot partition: partition 7 holds a disproportionate share of traffic because the key is merchant_id and one large merchant dominates the evening peak. Its single owning consumer cannot keep up no matter how many replicas exist."
        ],
        p: [
          "Each problem makes the others worse: rebalances stop work and cause duplicates, which slows the group, which grows lag, which makes batches bigger."
        ]
      },
      {
        h: "Immediate mitigation",
        p: [
          "Break the loop first. Pin the Deployment at 24 replicas (set HPA min and max to 24 temporarily) so there are no scale-driven rebalances and every partition has an owner. Lower max.poll.records to something that clearly finishes in time at peak latency (for example 100) and raise max.poll.interval.ms to give headroom. Raise the memory limit to stop OOM kills. These are config changes and a rollout, which itself causes one controlled rebalance, so do them together.",
          "If lag is still breaching the SLO, scale the bottleneck rather than the consumer: confirm with the payment provider whether higher concurrency is allowed, and check database connection pool saturation. Avoid resetting offsets to skip data for payments; every record must be processed exactly once in effect, so processing must be idempotent (dedupe on the payment id) before any replay or retry tricks."
        ],
        code: {
          lang: "properties",
          src: [
            "# consumer config changes for the incident",
            "max.poll.records=100                  # each batch completes well within the poll interval",
            "max.poll.interval.ms=600000           # headroom for downstream latency spikes",
            "enable.auto.commit=false              # commit after the batch is processed",
            "partition.assignment.strategy=org.apache.kafka.clients.consumer.CooperativeStickyAssignor",
            "group.instance.id=${POD_NAME}         # static membership: restarts within session timeout do not rebalance",
            "# On Kafka 4.x brokers and clients prefer the new protocol instead of the assignor setting:",
            "# group.protocol=consumer"
          ]
        }
      },
      {
        h: "Durable fix and design for 3x peak",
        p: [
          "Make processing faster per partition. Process records concurrently within a partition where ordering allows, for example with a key-ordered parallel consumer library or an internal worker pool keyed by payment id, committing only offsets whose records are fully done. Batch calls to the database. Put timeouts and a circuit breaker on the payment provider so a slow dependency cannot stall the poll loop, and send records that fail repeatedly to a retry topic and then a dead-letter topic rather than blocking the partition.",
          "Fix the rebalances structurally. Use the KIP-848 consumer group protocol on Kafka 4.x (group.protocol=consumer), which assigns partitions on the broker and only moves the partitions that need to move, or at least cooperative sticky assignment with static membership (group.instance.id from the pod name). Replace the CPU HPA with KEDA's Kafka scaler driven by lag, capped at the partition count, with a scale-down stabilisation window so it does not flap.",
          "Fix the data layout. Increase partitions to cover 3x peak with headroom, for example 72, planned as a migration because adding partitions changes key to partition mapping and breaks per-key ordering during the change: either pause producers briefly and drain, or create a new topic and cut producers and consumers over. Address the hot key: if ordering is only needed per payment rather than per merchant, key by payment id; if per-merchant order is required, split large merchants with a sub-key (merchant plus bucket) and handle ordering within the bucket."
        ],
        code: {
          lang: "yaml",
          src: [
            "# KEDA: scale consumers on lag, never beyond partition count",
            "apiVersion: keda.sh/v1alpha1",
            "kind: ScaledObject",
            "metadata: { name: payments-processor, namespace: payments }",
            "spec:",
            "  scaleTargetRef: { name: payments-processor }",
            "  minReplicaCount: 12",
            "  maxReplicaCount: 72                  # equals partition count after the migration",
            "  advanced:",
            "    horizontalPodAutoscalerConfig:",
            "      behavior: { scaleDown: { stabilizationWindowSeconds: 600 } }",
            "  triggers:",
            "    - type: kafka",
            "      metadata:",
            "        bootstrapServers: kafka-bootstrap.kafka:9092",
            "        consumerGroup: payments-processor",
            "        topic: order-events",
            "        lagThreshold: \"5000\"           # target lag per replica"
          ]
        }
      },
      {
        h: "Monitoring, SLOs and follow-ups",
        list: [
          "SLI: lag expressed as time (age of the oldest unprocessed record) per partition, with the SLO of 2 minutes; alert on burn rate, not on a raw record count.",
          "Alert separately on max per-partition lag versus the median, which catches hot partitions and stuck consumers that a total hides.",
          "Track rebalance rate, poll interval exceedances, batch processing time percentiles, dead-letter topic rate and downstream latency on one dashboard.",
          "Load test at 3x peak with production-like key distribution before the next seasonal event, including a dependency slowdown scenario.",
          "Follow-ups an interviewer may ask: exactly-once versus idempotent processing, how to replay from a time safely, and when a share group (queue semantics) would suit this workload better than a consumer group."
        ],
        p: [
          "The headline for the postmortem: the group was scaled on a signal unrelated to its work, and its configuration let a slow dependency turn into a rebalance storm. Lag-based scaling, bounded batches, a modern rebalance protocol and a better key fix the class of problem, not just this evening."
        ]
      }
    ]
  }
]);
