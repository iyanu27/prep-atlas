// Extra lessons slotted into existing modules (m5, m10, m11). Loaded after the module files.
window.DEVOPS_EXTRA = (window.DEVOPS_EXTRA || []).concat([
  {
    module: "m5",
    after: "observability",
    lessons: [
      {
        id: "elk-efk-logging",
        title: "Centralised logging with the Elastic stack (ELK and EFK)",
        mins: 150,
        summary: "Run and operate centralised logging on Elasticsearch: understand indices, shards, replicas, mappings, data streams and ILM well enough to keep a cluster green, choose between Logstash, Beats, Elastic Agent and Fluent Bit for shipping, search logs in Kibana with KQL, and deploy EFK on Kubernetes with a Fluent Bit DaemonSet and the ECK operator. You will also be able to explain the Elastic licence history, where OpenSearch fits, and when Loki is the cheaper answer.",
        sections: [
          {
            h: "Why centralised logging, and what the Elastic stack actually is",
            p: [
              "Logs on individual servers and pods disappear when the pod is rescheduled or the disk rotates, and nobody can grep fifty nodes during an incident. Centralised logging ships every line to one store where it is indexed, searchable by field, kept for a defined time, and access-controlled. The observability lesson framed logs as one of three signals; this lesson is about running the most common full-text log store well.",
              "ELK stands for Elasticsearch (the search and storage engine), Logstash (a server-side processing pipeline) and Kibana (the UI). Elastic now calls the whole family the Elastic Stack and adds Beats (small single-purpose shippers such as Filebeat) and Elastic Agent (one agent managed centrally through Fleet that replaces several Beats). EFK swaps Logstash for Fluentd or, far more often today, Fluent Bit, which is the usual log collector on Kubernetes.",
              "The defining trait of Elasticsearch is that it indexes the content of every log line: each field goes into an inverted index, so a search for a user id or an error string across billions of lines comes back in seconds. That is powerful for ad hoc investigation and security work. It is also why it costs more in CPU, memory and disk than a label-indexed store like Loki. Most design decisions in this lesson are about controlling that cost."
            ]
          },
          {
            h: "Elasticsearch concepts an operator must know",
            p: [
              "An index is a logical collection of documents (here, log events as JSON). Each index is split into primary shards, and each primary can have replica shards on other nodes. A shard is a self-contained Lucene index; it is the unit of distribution, recovery and parallelism. Replicas give redundancy and extra read capacity. The number of primaries is fixed when the index is created, which is one reason logs are written to many time-based indices rather than one huge index.",
              "Cluster health is the colour you will be asked about. Green means all primaries and replicas are assigned. Yellow means all primaries are assigned but some replicas are not, which is normal on a single-node cluster because a replica may not sit on the same node as its primary. Red means at least one primary shard is unassigned, so some data is unavailable and writes to that index fail. The allocation explain API tells you why a shard is unassigned, and it is the first command to run.",
              "A mapping defines field types. Dynamic mapping guesses types from the first document it sees, which bites log pipelines: if one service logs status as a number and another as the string \"ok\", the second is rejected with a mapping conflict. Every new field name also adds to the mapping, and a service that logs arbitrary keys (user ids as field names) causes a mapping explosion. Use index templates with explicit mappings for known fields, keyword type for ids and enums, text only where you need full-text search, and limit dynamic fields."
            ],
            list: [
              "Node roles: master-eligible nodes manage cluster state (run three for quorum), data nodes hold shards (often split into hot, warm, cold and frozen tiers), ingest nodes run ingest pipelines, coordinating nodes route requests.",
              "Shard sizing rule of thumb: aim for primaries of roughly 10 to 50 GB and avoid thousands of tiny shards, because every shard costs heap and cluster-state overhead.",
              "Heap: give the JVM about half the RAM up to roughly 31 GB so compressed object pointers stay enabled; the rest is filesystem cache, which Lucene relies on."
            ],
            code: {
              lang: "bash",
              src: [
                "# Health and the reason behind it",
                "curl -s localhost:9200/_cluster/health?pretty",
                "curl -s 'localhost:9200/_cat/indices?v&s=store.size:desc' | head",
                "curl -s 'localhost:9200/_cat/shards?v&h=index,shard,prirep,state,unassigned.reason' | grep -v STARTED",
                "curl -s localhost:9200/_cluster/allocation/explain?pretty",
                "curl -s 'localhost:9200/_cat/allocation?v'      # disk used per node",
                "",
                "# Index template for logs with explicit types for known fields",
                "curl -s -X PUT localhost:9200/_index_template/app-logs -H 'Content-Type: application/json' -d '{",
                "  \"index_patterns\": [\"logs-app-*\"], \"data_stream\": {}, \"priority\": 500,",
                "  \"template\": { \"settings\": { \"number_of_shards\": 1, \"index.lifecycle.name\": \"app-logs\" },",
                "    \"mappings\": { \"properties\": {",
                "      \"@timestamp\": {\"type\": \"date\"}, \"level\": {\"type\": \"keyword\"},",
                "      \"service\": {\"type\": \"keyword\"}, \"trace_id\": {\"type\": \"keyword\"},",
                "      \"message\": {\"type\": \"text\"}, \"status\": {\"type\": \"integer\"} } } } }'"
              ]
            }
          },
          {
            h: "Data streams and ILM: how logs age without anyone deleting indices by hand",
            p: [
              "A data stream is the modern way to store append-only time series like logs. You write to one name, such as logs-app-default, and Elasticsearch writes into hidden backing indices behind it. When the current backing index gets big or old enough, it rolls over to a new one. Searches against the data stream name cover all backing indices. This replaces the older pattern of daily indices plus a write alias.",
              "Index Lifecycle Management (ILM) is the policy that drives that ageing. A typical log policy: hot phase rolls over at 50 GB per primary shard or one day; warm phase after 7 days shrinks and force-merges to save resources and can move data to cheaper nodes; cold or frozen phase keeps rarely searched data on cheap storage or searchable snapshots in object storage; delete phase removes data after the retention period. Retention should come from a requirement (debugging needs 14 days, audit needs a year), not a guess.",
              "Retention is the biggest cost lever you have. Log volume times retention times replica count is roughly your disk bill. Common savings: shorter retention for debug and access logs, drop health check and noisy debug lines at the shipper, keep only one replica on warm data, move long-term audit data to snapshots in S3 or Blob storage, and avoid indexing large fields you never search (store them, or drop them). Elastic also offers a logsdb index mode that compresses log data much more aggressively; check whether your version and licence tier enable it."
            ],
            code: {
              lang: "bash",
              src: [
                "# ILM policy: roll over daily or at 50 GB, warm after 7 days, delete after 30",
                "curl -s -X PUT localhost:9200/_ilm/policy/app-logs -H 'Content-Type: application/json' -d '{",
                "  \"policy\": { \"phases\": {",
                "    \"hot\":    { \"actions\": { \"rollover\": { \"max_primary_shard_size\": \"50gb\", \"max_age\": \"1d\" } } },",
                "    \"warm\":   { \"min_age\": \"7d\", \"actions\": { \"forcemerge\": { \"max_num_segments\": 1 },",
                "                                             \"allocate\": { \"number_of_replicas\": 1 } } },",
                "    \"delete\": { \"min_age\": \"30d\", \"actions\": { \"delete\": {} } } } } }'",
                "",
                "# Where is each backing index in its lifecycle?",
                "curl -s 'localhost:9200/logs-app-*/_ilm/explain?pretty' | grep -E 'index\"|phase\"|step\"'"
              ]
            }
          },
          {
            h: "Shipping and parsing: Beats, Elastic Agent, Logstash, Fluent Bit and Fluentd",
            p: [
              "Collectors run next to the workload and tail files or receive logs; processors parse, enrich and route. Filebeat is Elastic's lightweight file tailer with modules for common formats. Elastic Agent bundles log, metric and security collection into one binary managed from Kibana through Fleet, and is Elastic's recommended path for new deployments. Logstash is a heavier JVM pipeline (input, filter, output) that shines at complex transformations like grok parsing of unstructured text, joins and routing to many outputs, but it needs real CPU and memory, so run it as a central tier rather than on every node.",
              "Fluent Bit is a small C collector with low memory use, a CNCF graduated project, and the default choice for Kubernetes node-level collection. Fluentd is its older Ruby sibling with a huge plugin ecosystem, now mostly used as an aggregator. Both are vendor-neutral: the same Fluent Bit config can send to Elasticsearch, OpenSearch, Loki, S3 or Kafka, which matters if you might change backends. Vector and the OpenTelemetry Collector are credible alternatives in the same space.",
              "Parsing is where pipelines break. The best fix is upstream: have applications log one JSON object per line with consistent field names (timestamp, level, service, trace_id, message). Then the shipper only needs to decode JSON, and fields arrive typed. For unstructured logs (nginx, legacy apps) use a parser at the edge (Fluent Bit regex parsers) or Elasticsearch ingest pipelines with grok or dissect, and always keep the original message so a parse failure loses structure but not data. Adopting the Elastic Common Schema (ECS) or OpenTelemetry semantic conventions for field names makes dashboards reusable across services."
            ],
            list: [
              "Put a buffer between shippers and Elasticsearch when volume is spiky or the cluster is shared: Fluent Bit filesystem buffering for short outages, Kafka for large pipelines (next lesson).",
              "Watch for backpressure: when Elasticsearch rejects bulk requests (HTTP 429), shippers retry and buffer; if buffers fill, they drop or stop reading, and logs silently stop arriving.",
              "Multiline logs (Java stack traces) need a multiline parser at the collector, or each stack frame becomes a separate event."
            ]
          },
          {
            h: "EFK on Kubernetes: Fluent Bit DaemonSet and the ECK operator",
            p: [
              "On Kubernetes, containers log to stdout and stderr, and the container runtime writes those streams to files under /var/log/containers on each node. A Fluent Bit DaemonSet runs one pod per node, mounts that directory read-only, tails the files, uses the kubernetes filter to add pod name, namespace, labels and container name from the API server, optionally merges the JSON log body into fields, and ships to Elasticsearch. The official Fluent Bit Helm chart sets up the DaemonSet, RBAC and config.",
              "ECK (Elastic Cloud on Kubernetes) is Elastic's operator. You declare an Elasticsearch resource with node sets (counts, roles, storage class, resources) and a Kibana resource that references it; the operator creates StatefulSets, TLS certificates, the elastic user secret, and handles rolling upgrades and scaling safely. Running Elasticsearch yourself on Kubernetes without an operator is possible but painful, because ordered restarts and shard relocation need care. The OpenSearch project has its own operator if you go that way.",
              "Plan for the stateful parts: fast persistent volumes (SSD-backed storage class), pod anti-affinity or topology spread so replicas land in different zones, PodDisruptionBudgets so node drains do not take out several data nodes at once, and resource requests that match heap settings. Keep the logging cluster separate from what it monitors where you can, so a broken application cluster does not take out its own logs."
            ],
            code: {
              lang: "yaml",
              src: [
                "# ECK: a small Elasticsearch cluster plus Kibana (install the ECK operator first)",
                "apiVersion: elasticsearch.k8s.elastic.co/v1",
                "kind: Elasticsearch",
                "metadata: { name: logs, namespace: logging }",
                "spec:",
                "  version: 9.6.1                     # a current 9.x release at the time of writing",
                "  nodeSets:",
                "    - name: default",
                "      count: 3",
                "      config: { node.roles: [master, data, ingest] }",
                "      volumeClaimTemplates:",
                "        - metadata: { name: elasticsearch-data }",
                "          spec:",
                "            accessModes: [ReadWriteOnce]",
                "            storageClassName: fast-ssd",
                "            resources: { requests: { storage: 200Gi } }",
                "---",
                "apiVersion: kibana.k8s.elastic.co/v1",
                "kind: Kibana",
                "metadata: { name: logs, namespace: logging }",
                "spec:",
                "  version: 9.6.1",
                "  count: 1",
                "  elasticsearchRef: { name: logs }"
              ]
            }
          },
          {
            h: "Kibana, KQL, licensing and when to pick ELK or Loki",
            p: [
              "In Kibana, Discover is where incidents are worked: choose a data view (an index pattern such as logs-app-*), set the time range, filter with KQL, add fields as columns and pivot from one event to related ones by trace_id. KQL is simple: service : \"checkout\" and level : \"error\", status >= 500, not path : \"/healthz\", message : \"timeout\" or field wildcards like host : web-*. Save searches, build Lens visualisations (error rate per service) into dashboards, and alert with Kibana rules. Field-level and document-level security and Kibana spaces let you give teams access to only their logs.",
              "Licensing history matters in interviews. Elasticsearch and Kibana were Apache 2.0 until early 2021, when Elastic moved them to a dual SSPL and Elastic License (ELv2) model to stop cloud providers offering them as a service. AWS responded by forking the last Apache-licensed version as OpenSearch and OpenSearch Dashboards. In 2024 Elastic added AGPLv3 as a third licence option for the free source code, so Elasticsearch can again be called open source, but the default distributions are still under ELv2 and many features sit in paid tiers. OpenSearch stays Apache 2.0 and is governed by the OpenSearch Software Foundation under the Linux Foundation since late 2024; Amazon OpenSearch Service runs it as a managed service.",
              "ELK or Loki? Elasticsearch indexes content, so arbitrary full-text search, high-cardinality fields, aggregations and security analytics (SIEM) are its strengths, and it costs more to run and tune. Loki indexes only a few labels and stores compressed chunks in object storage, so it is far cheaper per GB and simple to run with Grafana, but searching unindexed text means brute-force scanning, which is slow over long ranges. A common pattern: Loki for routine application debugging, Elasticsearch or OpenSearch where security, audit or analytics teams need rich search. If you already use a vendor (Datadog, Elastic Cloud, Splunk), compare ingest pricing against the people cost of running a cluster."
            ]
          }
        ],
        cheats: [
          ["_cluster/health", "Green, yellow or red plus counts of unassigned shards"],
          ["_cluster/allocation/explain", "Why a specific shard is unassigned; first stop for a red cluster"],
          ["_cat/allocation?v", "Disk used and shard count per node; check against watermarks"],
          ["Primary vs replica shard", "Primary takes writes; replica is a copy on another node for redundancy and reads"],
          ["Data stream", "Append-only name that writes to rolling hidden backing indices"],
          ["ILM", "Lifecycle policy: rollover in hot, shrink or move in warm and cold, delete at retention"],
          ["Index template", "Settings and mappings applied to new indices that match a pattern"],
          ["Disk watermarks", "Defaults 85 percent low, 90 percent high, 95 percent flood stage (indices go read-only)"],
          ["KQL", "Kibana query language: service : \"api\" and level : \"error\" and not path : \"/healthz\""],
          ["Fluent Bit DaemonSet", "One collector per node tailing /var/log/containers with Kubernetes metadata"],
          ["ECK", "Elastic Cloud on Kubernetes operator for Elasticsearch and Kibana resources"],
          ["OpenSearch", "Apache 2.0 fork of Elasticsearch 7.10, now under the Linux Foundation"]
        ],
        lab: {
          goal: "Run a single-node Elasticsearch, Kibana and Fluent Bit with Docker Compose, send structured JSON logs from a small app container through the Docker fluentd logging driver, and query them in Kibana with KQL.",
          steps: [
            "Create a folder with docker-compose.yml containing: elasticsearch (image docker.elastic.co/elasticsearch/elasticsearch:9.6.1 or another current 9.x tag, environment discovery.type=single-node, xpack.security.enabled=false, ES_JAVA_OPTS=-Xms1g -Xmx1g, port 9200), kibana (same version tag, ELASTICSEARCH_HOSTS=http://elasticsearch:9200, port 5601) and fluent-bit (image fluent/fluent-bit, port 24224, mounting ./fluent-bit.conf). Security is off only because this is a laptop lab.",
            "Write fluent-bit.conf with an INPUT forward on port 24224, a FILTER parser on the log key using the built-in json parser with Reserve_Data On, and an OUTPUT es with Host elasticsearch, Port 9200, Index logs-lab, Suppress_Type_Name On and Retry_Limit 5.",
            "Add a service app (image busybox) with logging driver fluentd and options fluentd-address=localhost:24224 and tag=app, depends_on fluent-bit, and a command that loops printing JSON lines such as {\"level\":\"info\",\"service\":\"lab\",\"status\":200,\"message\":\"ok\"}, with every tenth line at level error and status 500.",
            "Run docker compose up -d, wait for curl -s localhost:9200/_cluster/health?pretty to show status yellow or green, then curl -s 'localhost:9200/_cat/indices?v' and confirm logs-lab exists with a growing docs.count.",
            "Check the mapping with curl -s localhost:9200/logs-lab/_mapping?pretty and note what dynamic mapping chose for level and status. Explain why yellow is expected on one node (replicas cannot be assigned).",
            "Open http://localhost:5601, create a data view for logs-lab with @timestamp as the time field, and in Discover run the KQL level : \"error\" and status >= 500. Add level and status as columns and build a Lens bar chart of count by level.",
            "Stop Elasticsearch for one minute with docker compose stop elasticsearch, watch Fluent Bit retry in docker compose logs fluent-bit, start it again and check whether the gap filled. Then docker compose down -v to clean up."
          ],
          check: "Discover shows the app's JSON fields as separate typed fields (level, service, status, message), the KQL query returns only error events, and you can explain from the Fluent Bit logs what happened to events while Elasticsearch was down."
        },
        interview: [
          { q: "The cluster is yellow. Is that a problem?", a: "Yellow means every primary shard is assigned but at least one replica is not, so all data is readable and writable but you have lost redundancy for some shards. On a single-node cluster it is expected, because a replica cannot live on the same node as its primary; set replicas to 0 there or accept it. On a multi-node cluster I check _cat/shards for unassigned replicas and allocation explain for the reason: often a node left, disk is above the low watermark, or allocation filtering does not match any node. It is not an outage, but losing another node while yellow can make it red, so I treat it as urgent but not an emergency." },
          { q: "How do you control the cost of a large logging cluster?", a: "Volume, retention and replicas drive almost all of the cost. First I cut volume at the source and the shipper: drop health checks and debug logs in production, sample very chatty access logs, and avoid indexing large fields nobody searches. Then I set retention per data type with ILM, keep hot data on fast nodes for a few days, move older data to warm or cold tiers or searchable snapshots in object storage, and delete it when the requirement ends. I also fix shard sizing so we do not pay heap for thousands of tiny shards, and I compare against Loki for routine app logs where full-text indexing is not needed." },
          { q: "Logstash, Filebeat, Elastic Agent or Fluent Bit: how do you choose?", a: "On Kubernetes nodes I default to Fluent Bit as a DaemonSet because it is light, vendor-neutral and has good Kubernetes metadata enrichment; Elastic Agent is the better fit if the team is fully on the Elastic platform and wants Fleet management plus integrations and security data in one agent. Logstash is a central processing tier, not an edge agent: I add it when I need heavy transformation, enrichment from other sources or routing to several outputs, and I often put Kafka in front of it for buffering. For simple JSON logs, Elasticsearch ingest pipelines may be enough and Logstash is unnecessary." },
          { q: "What is the licensing situation with Elasticsearch and OpenSearch?", a: "Elasticsearch and Kibana moved from Apache 2.0 to SSPL plus the Elastic License in 2021, mainly to stop cloud providers reselling them. AWS forked version 7.10 as OpenSearch, which stayed Apache 2.0 and is now run by the OpenSearch Software Foundation under the Linux Foundation. In 2024 Elastic added AGPLv3 as an extra licence option, so there is an OSI-approved open source path again, although default builds ship under the Elastic License and many features are paid. In practice I care about whether our use, such as offering search as a service, conflicts with the licence, which features we need from paid tiers, and whether a managed offering is cheaper than running it." },
          { q: "Some logs from one service never show up in Elasticsearch. How do you debug it?", a: "I follow the path. First confirm the app is actually writing the lines to stdout or the expected file. Then check the collector's logs and metrics for parse errors, retries or dropped records, and whether its filters or routing exclude that namespace. Next I look at Elasticsearch: bulk rejections, mapping conflicts (a field that is a number in the template but a string in these logs gets the whole document rejected), or an index that is read-only because of the flood-stage watermark. Mapping conflicts are the classic cause when only one service is missing, and the fix is a consistent schema or an explicit template, with a dead-letter index for failures." },
          { q: "When would you choose Loki over Elasticsearch?", a: "I choose Loki when the main use is engineers debugging their own services with known labels like namespace, app and pod, logs are high volume, and cost matters. Loki stores compressed chunks in object storage and only indexes labels, so it is much cheaper and easier to operate, and it fits naturally with Prometheus and Grafana. I choose Elasticsearch or OpenSearch when people need fast full-text and field search across everything, heavy aggregations, or security analytics, and when there is budget and skill to run it. Many teams run both, routed by log type." }
        ],
        quiz: [
          { q: "A cluster reports status red. What does that mean?", options: ["Some replica shards are unassigned but all primaries are fine", "At least one primary shard is unassigned, so some data is unavailable", "The cluster has no master node at all", "CPU usage is above 90 percent on a data node"], answer: 1, why: "Red means at least one primary is unassigned, so its data cannot be read and writes to that index fail. Unassigned replicas alone give yellow. A missing master usually makes the API fail rather than return red, and health colour is about shard allocation, not CPU." },
          { q: "What happens by default when a data node's disk passes the flood-stage watermark (95 percent)?", options: ["Elasticsearch deletes the oldest indices on that node", "Nothing until the disk is completely full", "Indices with a shard on that node get a read_only_allow_delete block, so writes fail", "The node is removed from the cluster"], answer: 2, why: "At flood stage Elasticsearch sets index.blocks.read_only_allow_delete on affected indices to protect the node; recent versions remove the block automatically once usage drops below the high watermark. It never deletes data on its own, and the low and high watermarks act earlier by stopping new shards and moving shards away." },
          { q: "Why is Fluent Bit usually deployed as a DaemonSet on Kubernetes?", options: ["Because it needs one instance per node to tail container log files on that node", "Because DaemonSets get more CPU than Deployments", "Because Elasticsearch only accepts connections from DaemonSets", "Because it must run on the control plane only"], answer: 0, why: "Container logs are written to files on each node, so a collector must run on every node to read them. DaemonSets do not get special CPU, Elasticsearch accepts any client, and collectors run on worker nodes, not only the control plane." },
          { q: "Which is the main reason Loki is usually cheaper than Elasticsearch for the same log volume?", options: ["Loki does not store the log lines at all", "Loki only indexes a small set of labels and keeps compressed chunks in object storage", "Loki keeps logs only for 24 hours", "Loki has no replication"], answer: 1, why: "Loki indexes labels rather than content and stores compressed log chunks in cheap object storage, so it needs far less CPU, memory and disk. It does store the lines, retention is configurable, and it does replicate data during ingestion." }
        ]
      }
    ]
  },
  {
    module: "m5",
    after: "elk-efk-logging",
    lessons: [
      {
        id: "kafka-event-streaming",
        title: "Kafka for DevOps and SRE: event streaming you can operate",
        mins: 150,
        summary: "Understand Kafka the way an operator needs to: topics, partitions, offsets, consumer groups, replication and the ISR, KRaft-only clusters in Kafka 4.x, retention, and producer durability settings. You will be able to measure consumer lag as the key SLI, run Kafka on Kubernetes with Strimzi or choose a managed service, and use Kafka as a buffer in a log pipeline.",
        sections: [
          {
            h: "What Kafka is and why platform teams end up running it",
            p: [
              "Kafka is a distributed, append-only commit log. Producers append records to topics; records are kept for a configured time or size whether or not anyone has read them; consumers read at their own pace and remember their position. That last point is the difference from a classic queue such as RabbitMQ or SQS, where a message is gone once it is acknowledged. In Kafka, many independent consumers can read the same data, and a consumer can rewind and replay.",
              "That design makes Kafka a good backbone for event-driven microservices, change data capture from databases, stream processing, and, for DevOps teams specifically, a buffer in front of log and metric pipelines. If Elasticsearch is slow or down for an hour, shippers keep writing to Kafka and the indexers catch up later instead of dropping data. The cost is that Kafka itself is a stateful distributed system with its own failure modes, and it is usually the platform or SRE team that gets paged for it.",
              "Kafka 4.0, released in March 2025, was the first major release that runs entirely without Apache ZooKeeper. Metadata is managed by KRaft, a Raft-based quorum of controller nodes inside Kafka itself. Clusters still on ZooKeeper must migrate to KRaft on a 3.x release before upgrading to 4.x. If a tutorial tells you to start ZooKeeper first, it is out of date."
            ]
          },
          {
            h: "Topics, partitions, offsets and consumer groups",
            p: [
              "A topic is split into partitions. Each partition is an ordered log, and each record in it gets a sequential offset. Ordering is guaranteed only within a partition, so the record key matters: records with the same key (an order id, a customer id, a hostname) hash to the same partition and stay in order. Records with no key are spread across partitions. Partitions are also the unit of parallelism: a topic with 12 partitions can be read by at most 12 consumers in one group at the same time.",
              "A consumer group is a set of consumers that share the work of reading a topic. Each partition is assigned to exactly one consumer in the group. Consumers commit the offset they have processed to an internal topic (__consumer_offsets), so after a restart they continue where they left off. Different groups read independently, so the indexer group and the archiver group each get every record.",
              "When consumers join, leave or are judged dead (missed heartbeats, or took longer than max.poll.interval.ms between polls), the group rebalances and partitions are reassigned. With the classic protocol, a rebalance could pause the whole group. Cooperative incremental assignment and, in Kafka 4.0, the generally available new consumer group protocol (KIP-848, enabled on the client with group.protocol=consumer) move assignment to the broker and make rebalances incremental, so only the partitions that need to move are paused. Frequent rebalances are a classic cause of lag."
            ],
            list: [
              "Choose partition count for peak consumer parallelism and throughput, with headroom; you can add partitions later but it changes which partition a key maps to.",
              "Delivery semantics: at-most-once (commit before processing), at-least-once (commit after processing, the usual default; make processing idempotent), exactly-once (idempotent producer plus transactions, within Kafka).",
              "Kafka 4.x also adds share groups (queues for Kafka, KIP-932), where several consumers can read the same partition like a work queue; useful, but still newer than consumer groups."
            ]
          },
          {
            h: "Replication, the ISR and durable producers",
            p: [
              "Each partition has a replication factor, normally 3 in production. One replica is the leader and handles reads and writes; followers copy from it. The in-sync replica set (ISR) is the leader plus followers that are caught up within replica.lag.time.max.ms. If the leader's broker dies, the controller elects a new leader from the ISR, so no acknowledged data is lost. Under-replicated partitions (ISR smaller than the replica set) are a key broker health metric: they mean you are one failure away from trouble.",
              "Durability is a contract between producer and topic. With acks=all, the leader only acknowledges a write once every replica in the ISR has it. Combined with min.insync.replicas=2 on a replication factor 3 topic, a write succeeds only if at least two copies exist; if the ISR shrinks to one, producers get NotEnoughReplicas errors rather than silently writing to a single copy. That is the standard setting for data you cannot lose. acks=1 is faster but loses data if the leader dies before followers copy it.",
              "Modern Java clients default to acks=all and enable.idempotence=true, which stops retries from creating duplicates or reordering within a partition. Throughput comes from batching: linger.ms lets the producer wait a few milliseconds to fill batches, batch.size caps them, and compression (zstd or lz4) cuts network and disk use a lot for text such as logs. Keep unclean.leader.election.enable=false unless you would rather be available than correct."
            ],
            code: {
              lang: "properties",
              src: [
                "# Topic: three copies, at least two must have each write",
                "# kafka-topics.sh --create --topic app-logs --partitions 12 --replication-factor 3 \\",
                "#   --config min.insync.replicas=2 --config retention.ms=259200000 --bootstrap-server $BS",
                "",
                "# Producer settings for a log pipeline (durable, efficient)",
                "acks=all",
                "enable.idempotence=true",
                "compression.type=zstd",
                "linger.ms=20",
                "batch.size=262144",
                "delivery.timeout.ms=120000",
                "",
                "# Consumer settings",
                "group.id=log-indexer",
                "enable.auto.commit=false          # commit after the batch is safely indexed",
                "max.poll.records=500",
                "max.poll.interval.ms=300000       # processing a batch must finish within this",
                "group.protocol=consumer           # KIP-848 protocol on Kafka 4.x brokers and clients"
              ]
            }
          },
          {
            h: "Retention, compaction and sizing",
            p: [
              "Retention is per topic: retention.ms (time) and retention.bytes (per partition size). Data is stored in segment files and whole segments are deleted once they pass retention, so disk usage is roughly ingest rate times retention times replication factor, plus headroom. A log buffer topic usually needs hours to a few days, enough to survive a downstream outage over a weekend, not months. Running a broker disk to 100 percent stops it, so alert well before that.",
              "Compacted topics (cleanup.policy=compact) keep only the latest record per key instead of deleting by age. They are used for state such as configuration or the latest status of each entity, and internally for consumer offsets. Do not use compaction for logs. Tiered storage, available in recent Kafka and in most managed services, moves older segments to object storage so long retention no longer means huge local disks.",
              "Size from the numbers: peak MB per second in and out, retention, replication factor, partition count and consumer fan-out. Network is often the first limit, because every byte written is copied to two followers and read by each consumer group. Keep partition counts reasonable per broker: each partition has files, memory and leader-election cost, and very high counts slow recovery."
            ]
          },
          {
            h: "Consumer lag: the SLI that matters, and how to monitor Kafka",
            p: [
              "Consumer lag for a partition is the log end offset minus the group's committed offset: how many records are waiting. Lag tells you whether consumers keep up, and for a log pipeline it is directly the freshness of your logs. Raw record counts are hard to alert on because they depend on traffic, so many teams convert lag to time (how old is the oldest unprocessed record) and set an SLO such as logs searchable within 60 seconds for 99 percent of minutes.",
              "Lag that grows steadily means consumers are too slow: scale consumers up to the partition count, speed up processing, or fix a slow downstream such as an overloaded Elasticsearch. Lag that is high on one partition only means a hot key or a stuck consumer. Lag that saw-tooths with gaps where no partitions are consumed often means rebalance storms, frequently caused by processing taking longer than max.poll.interval.ms or by pods being killed for memory.",
              "Kafka exposes broker and client metrics over JMX. On Kubernetes, the Prometheus JMX exporter (which Strimzi can configure) turns them into Prometheus metrics, and a lag exporter such as kafka-exporter or Burrow reports per-group, per-partition lag. Alert on: under-replicated partitions above zero, offline partitions, active controller count not equal to one, disk usage, request latency, and consumer lag or lag in seconds per critical group."
            ],
            code: {
              lang: "bash",
              src: [
                "# Describe a group: CURRENT-OFFSET, LOG-END-OFFSET, LAG and owner per partition",
                "kafka-consumer-groups.sh --bootstrap-server $BS --describe --group log-indexer",
                "",
                "# Is any partition under-replicated or without a leader?",
                "kafka-topics.sh --bootstrap-server $BS --describe --under-replicated-partitions",
                "kafka-topics.sh --bootstrap-server $BS --describe --unavailable-partitions",
                "",
                "# Replay: reset a stopped group to an earlier time (dry run first, then --execute)",
                "kafka-consumer-groups.sh --bootstrap-server $BS --group log-indexer --topic app-logs \\",
                "  --reset-offsets --to-datetime 2026-12-16T08:00:00.000 --dry-run",
                "",
                "# PromQL with kafka-exporter: total lag for a group, and its growth rate",
                "# sum by (consumergroup) (kafka_consumergroup_lag{consumergroup=\"log-indexer\"})",
                "# deriv(sum(kafka_consumergroup_lag{consumergroup=\"log-indexer\"})[10m:])"
              ]
            }
          },
          {
            h: "Running Kafka: Strimzi on Kubernetes or a managed service",
            p: [
              "Strimzi is the CNCF operator for Kafka on Kubernetes. You declare a Kafka resource and one or more KafkaNodePool resources (for example a pool of three controllers and a pool of brokers with their storage), and the operator creates the pods, services, TLS certificates and listeners and performs rolling upgrades in a safe order. KafkaTopic and KafkaUser resources let teams manage topics and ACLs through GitOps, and Cruise Control integration rebalances partitions across brokers. Current Strimzi releases (1.x) support KRaft only and use the kafka.strimzi.io/v1 API; older v1beta2 manifests must be converted before upgrading.",
              "Managed options remove most of that work. Amazon MSK (provisioned or serverless), Confluent Cloud, Aiven and Azure Event Hubs all accept Kafka clients. Event Hubs is worth knowing for Azure shops: Standard and higher tiers expose a Kafka-compatible endpoint, so existing producers and consumers work by changing the bootstrap server and authentication, although it is not real Kafka and some admin APIs and features differ. Managed services still leave you owning topic design, client configuration, lag monitoring and cost.",
              "The decision is mostly about people. Self-managed Kafka needs someone who understands partition reassignment, broker upgrades, disk planning and client tuning. If Kafka is not your product, a managed service is usually cheaper once you count engineer time. If all you need is a buffer for logs, also consider whether the shipper's own disk buffering, or a simpler queue, is enough."
            ],
            code: {
              lang: "yaml",
              src: [
                "# Strimzi: KRaft cluster with a broker node pool (controllers would be a second pool)",
                "apiVersion: kafka.strimzi.io/v1                 # Strimzi 1.x; older releases used v1beta2",
                "kind: KafkaNodePool",
                "metadata: { name: brokers, namespace: kafka, labels: { strimzi.io/cluster: logs } }",
                "spec:",
                "  replicas: 3",
                "  roles: [broker]",
                "  storage: { type: persistent-claim, size: 500Gi, class: fast-ssd }",
                "---",
                "apiVersion: kafka.strimzi.io/v1                 # Strimzi 1.x; older releases used v1beta2",
                "kind: KafkaTopic",
                "metadata: { name: app-logs, namespace: kafka, labels: { strimzi.io/cluster: logs } }",
                "spec:",
                "  partitions: 12",
                "  replicas: 3",
                "  config: { min.insync.replicas: 2, retention.ms: 259200000, compression.type: zstd }"
              ]
            }
          }
        ],
        cheats: [
          ["Partition", "Ordered log within a topic; unit of parallelism and ordering"],
          ["Offset", "Position of a record in a partition; consumers commit the last processed one"],
          ["Consumer group", "Consumers sharing a topic; each partition goes to one member"],
          ["Consumer lag", "Log end offset minus committed offset; the main freshness SLI"],
          ["ISR", "In-sync replicas: leader plus followers that are caught up"],
          ["acks=all + min.insync.replicas=2", "Write succeeds only when at least two replicas have it"],
          ["enable.idempotence=true", "No duplicates or reordering from producer retries"],
          ["KRaft", "Built-in Raft metadata quorum; the only mode in Kafka 4.x"],
          ["kafka-consumer-groups.sh --describe", "Per-partition offsets, lag and owners for a group"],
          ["Rebalance", "Partition reassignment when group membership changes; frequent ones cause lag"],
          ["Strimzi", "Kubernetes operator: Kafka, KafkaNodePool, KafkaTopic, KafkaUser resources"],
          ["Event Hubs Kafka endpoint", "Azure service that speaks the Kafka protocol; not full Kafka"]
        ],
        lab: {
          goal: "Run a single-node KRaft Kafka in Docker, create a topic, produce and consume records with a consumer group, and watch consumer lag grow and drain.",
          steps: [
            "Start a broker with the official image, which runs a combined broker and controller in KRaft mode by default: docker run -d --name kafka -p 9092:9092 apache/kafka:4.4.0 (or a newer 4.x tag). Confirm there is no ZooKeeper anywhere with docker logs kafka | grep -i kraft.",
            "Create a topic with three partitions: docker exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic app-logs --partitions 3 --replication-factor 1, then describe it with --describe --topic app-logs and note leader and ISR per partition.",
            "Produce keyed records: docker exec -i kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic app-logs --reader-property parse.key=true --reader-property key.separator=: (Kafka 4.x renamed the old --property flag) and type lines such as web-1:{\"level\":\"error\",\"msg\":\"timeout\"}. Exit with Ctrl-D.",
            "Consume as a group: docker exec kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic app-logs --group indexer --from-beginning --formatter-property print.key=true --formatter-property print.partition=true --timeout-ms 10000 (the TimeoutException it prints when it exits is expected). Notice records with the same key always land on the same partition.",
            "Generate load while the group is stopped: docker exec kafka /opt/kafka/bin/kafka-producer-perf-test.sh --topic app-logs --num-records 200000 --record-size 200 --throughput -1 --producer-props bootstrap.servers=localhost:9092 acks=all compression.type=lz4.",
            "Check lag: docker exec kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group indexer. LAG should be about 200000 spread across the partitions.",
            "Run the consumer for the indexer group again (drop --from-beginning) in one terminal and re-run the describe command in another until LAG reaches 0. Then reset offsets with --reset-offsets --to-earliest --execute while the group is stopped and watch lag jump back up. Clean up with docker rm -f kafka."
          ],
          check: "The describe output shows lag rising to roughly the number of produced records while the group is stopped, falling to zero while it runs, and returning after an offset reset; you can explain why keyed records stayed on one partition."
        },
        interview: [
          { q: "What is consumer lag and how would you alert on it?", a: "Lag is the difference between the newest offset in a partition and the offset the consumer group has committed, so it is how much work is waiting. Raw counts depend on traffic, so I prefer lag expressed in time, or alerting when lag keeps growing for several minutes rather than on a fixed number. For a log pipeline I tie it to an SLO like logs searchable within a minute, and I page only when that SLO is at risk. I also watch per-partition lag, because one hot or stuck partition can hide inside a healthy total." },
          { q: "How do acks, min.insync.replicas and replication factor work together?", a: "Replication factor sets how many copies of each partition exist. acks=all makes the leader wait until all in-sync replicas have the record before acknowledging it. min.insync.replicas sets how many replicas must be in the ISR for an acks=all write to be accepted at all. With RF 3 and min ISR 2 you can lose one broker and keep writing with no data loss; losing two makes producers fail instead of writing a single copy, which is the safe trade-off for important data. For lossy telemetry some teams accept acks=1 for lower latency." },
          { q: "What changed with KRaft and Kafka 4.0?", a: "Kafka used to keep cluster metadata in a separate ZooKeeper ensemble. KRaft moves that into Kafka itself, with a small quorum of controller nodes using a Raft log, which removes a separate system to run and secure and lets clusters handle many more partitions with faster failover. Kafka 4.0 removed ZooKeeper mode completely, so clusters must be migrated to KRaft on a late 3.x version before upgrading. Operationally you now plan for controller nodes, usually three, often in their own node pool on Kubernetes." },
          { q: "Why would you put Kafka between log shippers and Elasticsearch?", a: "It decouples collection from indexing. If Elasticsearch is slow, being upgraded or down, shippers keep writing to Kafka and indexers catch up afterwards, so we do not lose logs or push backpressure onto nodes. It also lets several consumers read the same stream, for example an indexer, an S3 archiver and a security analytics job, and it lets us replay data after fixing a parsing bug. The cost is another stateful system to run, so for smaller setups I would first try the shipper's disk buffering or a managed Kafka service." },
          { q: "How many partitions should a topic have?", a: "Enough for peak parallelism and throughput, with headroom. I estimate the peak write rate and the rate one consumer instance can process, divide, and add margin for growth, since the partition count caps how many consumers in a group can work in parallel. Adding partitions later is possible but remaps keys to partitions and breaks per-key ordering for a while. Too many partitions also costs memory, file handles and recovery time on brokers, so I avoid going into thousands for a modest workload." },
          { q: "Strimzi, MSK, Confluent Cloud or Event Hubs?", a: "It depends on where we run and who will operate it. Strimzi is a solid choice if we already run Kubernetes well and want control, GitOps for topics and users, and no vendor premium, but we own upgrades, disks and incidents. MSK or Confluent Cloud remove broker operations and are usually cheaper than an engineer's time if Kafka is not our core business; Confluent adds a richer ecosystem. Event Hubs is attractive in Azure-only shops that just need Kafka-protocol ingestion, but it is not full Kafka, so I check the specific features and admin APIs our tools rely on." }
        ],
        quiz: [
          { q: "A topic has 6 partitions and a consumer group has 10 consumers. What happens?", options: ["Each consumer reads 0.6 of a partition", "Six consumers get one partition each and four sit idle", "Kafka automatically creates four more partitions", "All ten consumers read every partition"], answer: 1, why: "In a classic consumer group each partition is assigned to exactly one consumer, so extra consumers are idle standbys. Kafka never adds partitions on its own, and reading every partition would be ten separate groups." },
          { q: "With replication factor 3, min.insync.replicas=2 and acks=all, two brokers holding replicas of a partition fail. What do producers see?", options: ["Writes succeed with one copy", "Writes fail with a not-enough-replicas error until the ISR recovers", "Writes are silently dropped", "The topic is deleted"], answer: 1, why: "With only one in-sync replica left, acks=all writes cannot meet min.insync.replicas=2, so the broker rejects them and producers retry or fail. That is the intended trade: refuse writes rather than accept data held by a single copy." },
          { q: "Which change in Kafka 4.0 affects how you deploy a cluster?", options: ["Topics no longer have partitions", "ZooKeeper mode was removed, so clusters must run in KRaft mode", "Consumers must use HTTP instead of the Kafka protocol", "Replication was replaced by erasure coding"], answer: 1, why: "Kafka 4.0 dropped ZooKeeper support completely and requires KRaft controllers. Partitions, the binary Kafka protocol and replication are unchanged." },
          { q: "Lag rises in a saw-tooth pattern and consumer logs show repeated group rebalances during peak. What is a likely cause?", options: ["The topic has too much retention", "Processing a poll batch takes longer than max.poll.interval.ms, so consumers are kicked out of the group", "The producer uses compression", "The brokers run KRaft"], answer: 1, why: "If a consumer does not call poll again within max.poll.interval.ms, the group considers it failed and rebalances, pausing work. Under peak load batches take longer, which triggers exactly this loop. Retention, compression and KRaft do not cause rebalances." }
        ]
      }
    ]
  },
  {
    module: "m10",
    after: "azure-for-devops",
    lessons: [
      {
        id: "azure-app-service",
        title: "Azure App Service for DevOps engineers",
        mins: 140,
        summary: "Run web apps and APIs on Azure App Service the way a DevOps team should: pick the right plan, deploy code or containers from ACR with a managed identity, release with deployment slots and swap, keep secrets in Key Vault references, lock networking down with VNet integration and private endpoints, and automate it all from GitHub Actions with OIDC or from Azure DevOps. You will also be able to argue when App Service beats Container Apps or AKS and when it does not.",
        sections: [
          {
            h: "What App Service is: a managed web host on a plan you pay for",
            p: [
              "App Service is Azure's platform-as-a-service for HTTP workloads: web apps, REST APIs and background WebJobs. You bring code (for supported runtimes such as .NET, Java, Node.js, Python and PHP) or a container image, and Azure runs it on managed VMs with TLS, custom domains, scaling, deployment slots, authentication and logging built in. You do not patch the OS, manage a load balancer or run Kubernetes.",
              "Every app runs on an App Service plan, which is the set of VMs you pay for. Several apps can share one plan and its instances, which is cheap for small apps but means they compete for CPU and memory. The plan's tier decides the features: Free and Shared run on shared infrastructure for testing; Basic gives dedicated VMs but few features; Standard adds autoscale, deployment slots and daily backups; Premium v3 and the newer Premium v4 add faster hardware, more slots, zone redundancy and higher scale; Isolated v2 runs in an App Service Environment inside your own VNet for strict isolation.",
              "Choose Linux or Windows per plan. Linux plans run code on built-in runtime images or your own container, and support sidecar containers (for example an OpenTelemetry collector next to the app). Windows plans suit .NET Framework and IIS-specific apps. For new apps in Python, Node, Java or .NET, Linux is the usual choice and is cheaper."
            ],
            list: [
              "Slots need Standard or higher; autoscale needs Standard or higher; zone redundancy needs Premium and enough instances.",
              "Always On keeps the app loaded between requests so the first request is not slow; it is not available on Free.",
              "Scale up means a bigger tier or VM size; scale out means more instances of the same plan."
            ]
          },
          {
            h: "Deploying code or containers, and pulling from ACR with a managed identity",
            p: [
              "For code, the recommended path is zip deploy, ideally run-from-package: CI builds the artifact, zips it, and az webapp deploy uploads it. With WEBSITE_RUN_FROM_PACKAGE=1 the app runs directly from the mounted zip, which makes deployments atomic and the filesystem read-only, so nobody can hot-patch production by editing files. Avoid FTP and avoid building on the server in production; build once in CI.",
              "For containers, the app points at an image in Azure Container Registry. Do not use the ACR admin user or a registry password stored in app settings. Give the web app a managed identity, grant that identity the AcrPull role on the registry, and tell App Service to use managed identity credentials for the pull. Deploy by immutable tag (the git SHA) rather than latest, so a slot swap or restart never changes what runs by surprise.",
              "Linux apps listen on one port; App Service routes traffic to it. For containers set WEBSITES_PORT if the app does not listen on 80 or 8080. Logs from stdout and stderr appear in the log stream and can be shipped to Log Analytics. Keep the image small and the startup fast, because slot warm-up and scale-out both wait for it."
            ],
            code: {
              lang: "bash",
              src: [
                "RG=rg-shop-dev; PLAN=plan-shop-dev; APP=shop-api-$RANDOM; ACR=acrshopdev",
                "az group create -n $RG -l westeurope",
                "az appservice plan create -g $RG -n $PLAN --is-linux --sku S1",
                "",
                "# Web app from an ACR image, pulled with a system-assigned managed identity",
                "az webapp create -g $RG -p $PLAN -n $APP --container-image-name $ACR.azurecr.io/shop-api:3f9c2ab",
                "PRINCIPAL=$(az webapp identity assign -g $RG -n $APP --query principalId -o tsv)",
                "ACR_ID=$(az acr show -n $ACR --query id -o tsv)",
                "az role assignment create --assignee $PRINCIPAL --role AcrPull --scope $ACR_ID",
                "az webapp config set -g $RG -n $APP --generic-configurations '{\"acrUseManagedIdentityCreds\": true}'",
                "",
                "# Health check path, HTTPS only, TLS 1.2+, no FTP",
                "az webapp config set -g $RG -n $APP --generic-configurations '{\"healthCheckPath\": \"/healthz\"}' \\",
                "  --min-tls-version 1.2 --ftps-state Disabled",
                "az webapp update -g $RG -n $APP --https-only true",
                "",
                "# Code instead of a container: build in CI, then",
                "# az webapp deploy -g $RG -n $APP --src-path app.zip --type zip"
              ]
            }
          },
          {
            h: "Deployment slots and swap: blue-green on PaaS",
            p: [
              "A deployment slot is a second live app (with its own hostname, such as app-staging.azurewebsites.net) that runs on the same plan. The usual flow: deploy the new version to the staging slot, let it warm up, run smoke tests against the staging URL, then swap. A swap first applies production's slot-specific settings to staging and warms its instances by hitting them (the health check path or a configured warm-up path), and only then switches routing. Users never hit a cold app, and rollback is another swap.",
              "Settings can be sticky (slot settings) or travel with the code. Mark anything environment-specific as a slot setting: the database connection for staging versus production, feature flags for testing, the APPLICATIONINSIGHTS connection string if staging telemetry goes elsewhere. Settings that describe the build (the image tag, the app version) should swap with the code. Getting this wrong is the classic slot incident: staging config swapped into production.",
              "Useful refinements: swap with preview applies production settings to staging and pauses so you can verify before completing; auto swap swaps automatically after a successful deploy to a slot, which is convenient for lower environments; traffic routing sends a percentage of production traffic to a slot for a canary test. Remember that slots share the plan's CPU and memory, so a heavy staging load test can slow production, and that database schema changes still need to be backward compatible because both versions run at once during a swap."
            ],
            code: {
              lang: "bash",
              src: [
                "# Create a staging slot (copies config from production)",
                "az webapp deployment slot create -g $RG -n $APP --slot staging --configuration-source $APP",
                "",
                "# Environment-specific settings are sticky to the slot",
                "az webapp config appsettings set -g $RG -n $APP --slot staging \\",
                "  --slot-settings DB_NAME=shop_staging FEATURE_NEW_CHECKOUT=true",
                "",
                "# Deploy the new image to staging only, then smoke test it",
                "az webapp config container set -g $RG -n $APP --slot staging \\",
                "  --container-image-name $ACR.azurecr.io/shop-api:9d81e07",
                "curl -fsS https://$APP-staging.azurewebsites.net/healthz",
                "",
                "# Swap staging into production (warm-up happens before the switch)",
                "az webapp deployment slot swap -g $RG -n $APP --slot staging --target-slot production",
                "",
                "# Optional canary: 10 percent of production traffic to staging",
                "az webapp traffic-routing set -g $RG -n $APP --distribution staging=10"
              ]
            }
          },
          {
            h: "Configuration, secrets and networking",
            p: [
              "App settings become environment variables in the app and connection strings get typed prefixes. Never put secrets in them as plain values. Use Key Vault references: the setting value is @Microsoft.KeyVault(SecretUri=https://kv-shop.vault.azure.net/secrets/db-password/) and App Service resolves it at runtime using the app's managed identity, which needs the Key Vault Secrets User role (or an access policy on older vaults). Rotating the secret in Key Vault updates the app after a refresh, without a redeploy. Better still, let the app authenticate to Azure SQL, Storage or Service Bus with its managed identity and avoid secrets altogether.",
              "Networking has two directions. Inbound: by default the app has a public endpoint. Add a private endpoint to give it a private IP in your VNet and disable public network access, or use access restrictions to allow only Azure Front Door or Application Gateway. Outbound: VNet integration lets the app reach private resources (a database behind a private endpoint, an internal API) through a delegated subnet in your VNet, and with route-all enabled its outbound traffic follows your route tables and firewall. Private endpoint for inbound plus VNet integration for outbound is the standard locked-down pattern.",
              "Authentication for users can be handled by the built-in App Service authentication (Easy Auth) with Entra ID or other providers, which is fine for internal tools. For CI and administration, use Azure RBAC on the resource group with least privilege and Azure Policy to require HTTPS only, minimum TLS, disabled FTP and managed identities."
            ]
          },
          {
            h: "Scaling, health checks and diagnostics",
            p: [
              "Autoscale on Standard and above uses Azure Monitor rules on the plan: scale out when average CPU stays above 70 percent for 10 minutes, scale in when it stays under 30 percent, with sensible minimum and maximum instance counts and a cool-down. Premium plans also offer automatic scaling driven by HTTP traffic, with prewarmed instances, which is simpler for spiky web traffic. Scale-out only helps if the app is stateless: keep sessions in Redis or a database, not in memory or on local disk, and turn off ARR affinity cookies when you do not need sticky sessions.",
              "The health check feature pings a path on every instance about once a minute. Instances that keep failing are taken out of the load balancer rotation and, if they stay unhealthy, replaced. It needs at least two instances to add resilience. Make the endpoint cheap and honest: check that the app can serve requests and reach its critical dependency, but do not make it fail when an optional downstream is slow, or the whole fleet can be marked unhealthy at once.",
              "For diagnostics, enable container or application logging and use az webapp log tail for a live stream, send logs and metrics to Log Analytics through diagnostic settings for retention and KQL queries, and use Application Insights (with OpenTelemetry) for request traces and dependencies. The Diagnose and solve problems blade and the Kudu console (the scm site) help with restarts, memory exhaustion and failed container starts, which usually come down to the wrong port, a missing setting or an image pull failure."
            ],
            code: {
              lang: "bash",
              src: [
                "# Autoscale the plan on CPU: 2 to 6 instances",
                "az monitor autoscale create -g $RG -n plan-autoscale --resource $PLAN \\",
                "  --resource-type Microsoft.Web/serverfarms --min-count 2 --max-count 6 --count 2",
                "az monitor autoscale rule create -g $RG --autoscale-name plan-autoscale \\",
                "  --condition \"CpuPercentage > 70 avg 10m\" --scale out 1",
                "az monitor autoscale rule create -g $RG --autoscale-name plan-autoscale \\",
                "  --condition \"CpuPercentage < 30 avg 10m\" --scale in 1",
                "",
                "# Logs: container stdout to the filesystem, then a live stream",
                "az webapp log config -g $RG -n $APP --docker-container-logging filesystem",
                "az webapp log tail -g $RG -n $APP",
                "",
                "# Outbound into a VNet through a delegated subnet",
                "az webapp vnet-integration add -g $RG -n $APP --vnet vnet-shop --subnet snet-appsvc"
              ]
            }
          },
          {
            h: "Pipelines: GitHub Actions with OIDC, Azure DevOps, and choosing App Service vs Container Apps vs AKS",
            p: [
              "From GitHub Actions, authenticate with workload identity federation, not a client secret. Create an Entra app registration or user-assigned managed identity, add a federated credential that trusts your repository and environment, grant it a role on the resource group, and use azure/login with client-id, tenant-id and subscription-id plus the id-token: write permission. Then deploy to the staging slot, smoke test, and swap. Protect the production environment in GitHub with required reviewers so the swap needs approval.",
              "In Azure DevOps, the same flow uses a service connection with workload identity federation and the AzureWebApp or AzureRmWebAppDeployment task to deploy to a slot, followed by an AzureAppServiceManage task or an Azure CLI step to swap. The azure-devops-pipelines lesson covers environments and approvals; App Service only needs the slot name and a swap step.",
              "When to use what: App Service is the fastest path for a web app or API that fits one process per instance, needs slots and built-in auth, and does not need Kubernetes features. Azure Container Apps suits several containerised services that need scale to zero, event-driven scaling with KEDA, Dapr or jobs, without running a cluster. AKS is for when you need the full Kubernetes API, custom operators, service mesh, GPU pools or a shared platform for many teams, and you have people to run it. Many companies use all three: App Service for simple apps, Container Apps for event-driven microservices, AKS for the platform."
            ],
            code: {
              lang: "yaml",
              src: [
                "name: deploy-shop-api",
                "on: { push: { branches: [main] } }",
                "permissions: { id-token: write, contents: read }",
                "jobs:",
                "  deploy:",
                "    runs-on: ubuntu-latest",
                "    environment: production            # required reviewers gate the job",
                "    steps:",
                "      - uses: azure/login@v2",
                "        with:",
                "          client-id: ${{ vars.AZURE_CLIENT_ID }}",
                "          tenant-id: ${{ vars.AZURE_TENANT_ID }}",
                "          subscription-id: ${{ vars.AZURE_SUBSCRIPTION_ID }}",
                "      - uses: azure/webapps-deploy@v3",
                "        with:",
                "          app-name: shop-api",
                "          slot-name: staging",
                "          images: acrshopdev.azurecr.io/shop-api:${{ github.sha }}",
                "      - run: curl -fsS --retry 10 --retry-delay 6 https://shop-api-staging.azurewebsites.net/healthz",
                "      - run: az webapp deployment slot swap -g rg-shop -n shop-api --slot staging --target-slot production"
              ]
            }
          }
        ],
        cheats: [
          ["App Service plan", "The VMs you pay for; tier sets features, instance count sets scale"],
          ["Standard tier", "Lowest tier with deployment slots and autoscale"],
          ["az webapp deploy --type zip", "Upload a built package; pair with WEBSITE_RUN_FROM_PACKAGE=1"],
          ["acrUseManagedIdentityCreds", "Pull images from ACR with the app's managed identity (needs AcrPull)"],
          ["Deployment slot", "A live staging copy of the app on the same plan; swap to release"],
          ["Slot setting (sticky)", "Setting that stays with the slot instead of moving on swap"],
          ["@Microsoft.KeyVault(SecretUri=...)", "Key Vault reference resolved at runtime by the app's identity"],
          ["VNet integration", "Outbound traffic from the app into a VNet subnet"],
          ["Private endpoint", "Inbound private IP for the app; disable public access"],
          ["healthCheckPath", "Path pinged per instance; unhealthy instances leave rotation"],
          ["az webapp log tail", "Live stream of app and container logs"],
          ["azure/login with OIDC", "Federated credential from GitHub, no stored client secret"]
        ],
        lab: {
          goal: "Deploy a containerised app to App Service with the az CLI, add a staging slot, release a new version by swapping, roll back, and tear everything down. Slots need Standard (S1), which costs a little per hour, so the lab is designed to take under an hour; a Free (F1) Linux plan works for every step except slots.",
          steps: [
            "Log in with az login, set RG=rg-appsvc-lab and APP=appsvc-lab-$RANDOM, then az group create -n $RG -l westeurope and az appservice plan create -g $RG -n plan-lab --is-linux --sku S1.",
            "Create the app from a public sample image: az webapp create -g $RG -p plan-lab -n $APP --container-image-name nginxdemos/hello:plain-text, then curl https://$APP.azurewebsites.net and note the response.",
            "Set a health check and HTTPS only: az webapp config set -g $RG -n $APP --generic-configurations '{\"healthCheckPath\": \"/\"}' and az webapp update -g $RG -n $APP --https-only true. Add an app setting COLOR=blue as a slot setting with az webapp config appsettings set -g $RG -n $APP --slot-settings COLOR=blue.",
            "Create a staging slot with az webapp deployment slot create -g $RG -n $APP --slot staging, set COLOR=green as a slot setting on staging, and point staging at a different image: az webapp config container set -g $RG -n $APP --slot staging --container-image-name nginxdemos/hello:latest.",
            "Compare https://$APP.azurewebsites.net and https://$APP-staging.azurewebsites.net, then swap with az webapp deployment slot swap -g $RG -n $APP --slot staging --target-slot production and compare again. Check with az webapp config appsettings list for each slot that COLOR stayed with its slot while the image moved.",
            "Roll back by running the same swap command again and confirm production serves the original image. Stream logs during a request with az webapp log config -g $RG -n $APP --docker-container-logging filesystem and az webapp log tail -g $RG -n $APP.",
            "Tear down: az group delete -n $RG --yes --no-wait, and confirm with az group exists -n $RG after a few minutes."
          ],
          check: "After the first swap, production serves the image you put on staging while COLOR on production is still blue; after the second swap the original image is back; the resource group is deleted at the end."
        },
        interview: [
          { q: "How do deployment slots give you zero-downtime releases, and what can go wrong?", a: "I deploy to a staging slot, let it start and pass smoke tests on its own URL, then swap. During the swap App Service applies production's sticky settings to the staging instances, warms them up, and only then switches routing, so users never hit a cold app, and rollback is a second swap. What goes wrong is configuration: if environment-specific settings are not marked as slot settings, staging config ends up in production. Database changes must be backward compatible because old and new versions run together, and slots share the plan's capacity, so load testing staging can hurt production." },
          { q: "How should an App Service app pull images from ACR and read secrets?", a: "With a managed identity, not passwords. I enable a system or user-assigned identity on the app, give it AcrPull on the registry and set acrUseManagedIdentityCreds so pulls use it. For secrets I use Key Vault references in app settings, and the identity gets the Key Vault Secrets User role. Where the target service supports Entra auth, such as Azure SQL or Storage, I skip secrets entirely and have the app use its identity directly." },
          { q: "How do you lock down networking for an App Service app that talks to a private database?", a: "Inbound, I add a private endpoint so the app has a private IP in the VNet and turn off public network access, with Front Door or Application Gateway in front if it must be reachable from the internet. Outbound, I enable VNet integration into a delegated subnet so the app can reach the database's private endpoint, with route-all so egress goes through our firewall. Private DNS zones must be linked so names resolve to private IPs. I also enforce HTTPS only, minimum TLS 1.2 and disabled FTP through Azure Policy." },
          { q: "When would you choose App Service over Container Apps or AKS?", a: "App Service when the workload is a web app or API that runs as one process per instance and the team wants slots, built-in auth, easy custom domains and almost no infrastructure to run. Container Apps when there are several containerised services that need event-driven or scale-to-zero scaling, jobs, or Dapr, still without a cluster to manage. AKS when we need the Kubernetes API itself, operators, a mesh, special node pools or a shared multi-team platform, and we have the skills to operate it. Cost, team skills and existing tooling usually decide between close options." },
          { q: "How do you deploy to App Service from GitHub Actions securely?", a: "I use OIDC: an Entra app or user-assigned managed identity with a federated credential that trusts the specific repo and environment, granted a narrow role on the resource group. The workflow requests id-token: write and uses azure/login with client, tenant and subscription ids, so no secret is stored in GitHub. The job deploys an immutable image tag to the staging slot, smoke tests it, then swaps, and the production environment has required reviewers so the swap needs approval." },
          { q: "Instances keep restarting after a container deploy. Where do you look?", a: "First the log stream and the container logs for the startup error. The usual causes are the app listening on a different port than App Service expects (fix with WEBSITES_PORT), an image pull failure because the identity lacks AcrPull or the tag does not exist, a missing app setting or unresolved Key Vault reference that crashes startup, or a health check path that returns errors so instances are recycled. Diagnose and solve problems and the Kudu site show recent restarts and their reasons, and I compare the failing slot's settings with the last good one." }
        ],
        quiz: [
          { q: "Which App Service tier is the lowest that supports deployment slots?", options: ["Free", "Basic", "Standard", "Shared"], answer: 2, why: "Slots start at Standard, as does rule-based autoscale. Free and Shared are for testing on shared infrastructure, and Basic gives dedicated instances without slots." },
          { q: "You swap staging into production. Which setting stays in the staging slot?", options: ["The container image tag", "An app setting marked as a slot setting", "The application code", "Every app setting"], answer: 1, why: "Slot settings are sticky and remain with their slot; everything else, including the image or code and non-sticky settings, moves with the swap. That is why environment-specific values must be marked sticky." },
          { q: "What is the recommended way for an App Service app to pull a private image from ACR?", options: ["Enable the ACR admin user and store its password in app settings", "Make the registry public", "Use the app's managed identity with the AcrPull role and acrUseManagedIdentityCreds", "Copy the image to Docker Hub"], answer: 2, why: "A managed identity with AcrPull avoids stored credentials entirely. The admin user is a shared credential, a public registry exposes images, and copying to Docker Hub adds risk with no benefit." },
          { q: "An app must reach an Azure SQL database that only has a private endpoint. What does the app need?", options: ["A private endpoint on the app", "VNet integration so its outbound traffic can reach the VNet", "A public IP on the database", "Always On enabled"], answer: 1, why: "Reaching a private resource is outbound traffic, which needs VNet integration (plus private DNS). A private endpoint on the app controls inbound traffic only, a public IP defeats the design, and Always On only keeps the app loaded." }
        ]
      }
    ]
  },
  {
    module: "m11",
    after: "agentic-ai-for-ops",
    lessons: [
      {
        id: "agent-frameworks",
        title: "Agent frameworks for ops: LangChain, LangGraph and CrewAI",
        mins: 150,
        summary: "Know when an agent framework earns its place over the plain loop you built in the previous lesson, and use the main ones well. You will build a LangGraph state graph with nodes, conditional edges, a checkpointer and a human approval interrupt, understand LangChain's agent layer and CrewAI's crews, agents and tasks, connect MCP tools to them, and trace, evaluate, deploy and budget these agents like any other production service.",
        sections: [
          {
            h: "Framework or plain loop: what a framework actually buys you",
            p: [
              "The agentic-ai-for-ops lesson built an agent as a model, a list of tools and a while loop. For a single read-only assistant that is often all you need, and it is easy to debug because you can read every line. Frameworks become worth it when the hard part stops being the loop and becomes everything around it: pausing for a human and resuming hours later, surviving a process restart mid-run, branching on results, running steps in parallel, keeping per-incident memory, swapping model providers, and tracing every step.",
              "The three names you will hear most are related but different. LangChain is the integration and agent layer: a common interface to chat models, tools, retrievers and structured output, plus a ready-made agent (create_agent) with middleware hooks. LangGraph, from the same company, is the lower-level runtime: you model the workflow as a graph of steps over shared state, with durable checkpoints and interrupts; LangChain's agents run on top of it. CrewAI is an independent framework built around a team metaphor: agents with roles and goals are given tasks and run as a crew, with Flows for more deterministic orchestration.",
              "All three reached stable 1.x releases in late 2025 and move fast, so pin versions, read the changelog before upgrading, and be suspicious of tutorials more than a year old: older LangChain code (initialize_agent, AgentExecutor, LLMChain) and LangGraph's create_react_agent have been replaced by newer APIs. The rule for ops work is unchanged by any framework: read-only tools by default, explicit approval before anything that changes production, and full audit logs."
            ],
            list: [
              "Plain loop: one agent, few tools, short runs, no pause and resume. Least magic, least dependency risk.",
              "LangGraph: workflows with explicit steps, branching, approvals, retries and long-lived state. Most control.",
              "LangChain create_agent: a standard tool-calling agent quickly, with middleware for approvals, summarisation and guardrails.",
              "CrewAI: several role-based agents collaborating on a task, such as investigator plus writer; quick to prototype, less fine-grained control."
            ]
          },
          {
            h: "LangGraph: state, nodes, edges and checkpoints",
            p: [
              "A LangGraph program has four parts. The state is a typed dictionary (TypedDict or Pydantic model) that every step reads and updates; for incident triage it might hold the alert, gathered evidence, severity, proposed action and approval decision. Nodes are plain Python functions that take the state and return a partial update. Edges connect nodes: normal edges always go to the next node, and conditional edges call a routing function that picks the next node from the state. START and END mark the entry and exit.",
              "You compile the graph with a checkpointer. After every step the checkpointer saves the full state under a thread id, which for ops is naturally the incident or ticket id. That gives you durable execution (a crashed worker resumes from the last completed step), history you can inspect or replay (time travel), and the ability to pause indefinitely. InMemorySaver is for development; production uses a database-backed saver such as the Postgres checkpointer so any replica can resume any thread.",
              "The graph is just code, so you choose where the model is involved. A good ops pattern keeps deterministic steps deterministic: gather evidence with normal code calling read-only tools, use the model only where judgement is needed (summarise, classify, propose), and keep the action step under strict code control. That makes behaviour easier to test and far cheaper than letting a model decide every step."
            ],
            code: {
              lang: "python",
              src: [
                "# triage.py part 1: state and nodes",
                "import os",
                "from typing import TypedDict, Literal",
                "from langchain.chat_models import init_chat_model",
                "from langgraph.graph import StateGraph, START, END",
                "from langgraph.checkpoint.memory import InMemorySaver",
                "from langgraph.types import interrupt, Command",
                "",
                "llm = init_chat_model(os.getenv('MODEL', 'ollama:llama3.2'), temperature=0)",
                "",
                "class Triage(TypedDict, total=False):",
                "    alert: str; evidence: str; severity: str; proposal: str; approved: bool; result: str",
                "",
                "def gather(state: Triage) -> dict:",
                "    # Read-only evidence. In real life: Prometheus queries, kubectl get/describe, recent deploys.",
                "    return {'evidence': 'checkout pods restarted 14 times in 30m; last state OOMKilled; '",
                "                        'memory limit 256Mi; deploy v2.31 rolled out 35m ago'}",
                "",
                "def classify(state: Triage) -> dict:",
                "    prompt = ('You are an SRE. Alert: ' + state['alert'] + '\\nEvidence: ' + state['evidence'] +",
                "              '\\nFirst word: SEV1, SEV2 or SEV3. Then ONE remediation on one line.')",
                "    text = llm.invoke(prompt).content.strip()",
                "    sev = next((s for s in ('SEV1', 'SEV2', 'SEV3') if s in text), 'SEV2')",
                "    return {'severity': sev, 'proposal': text}"
              ]
            }
          },
          {
            h: "Human-in-the-loop: interrupt, approve, resume",
            p: [
              "An interrupt pauses the graph inside a node and hands a payload to the caller. In current LangGraph you call interrupt(value) in the node; the run stops, the checkpointer saves the state, and the caller receives the payload (in invoke output under the __interrupt__ key, or as an event when streaming). Later, possibly from a different process, you call the graph again with the same thread id and Command(resume=answer). The interrupt call then returns that answer and the node continues.",
              "Two details matter in practice. First, interrupts require a checkpointer and a thread id, because the pause is just saved state. Second, when the graph resumes, the interrupted node runs again from its beginning, so any side effect before the interrupt call happens twice. Keep approval nodes free of side effects and put the action in the next node, or make actions idempotent.",
              "For ops, the approval payload should contain everything a human needs to decide without opening five tabs: the proposed command, the target, the evidence, the blast radius and how to roll back. Send it to Slack or a ticket with approve and reject buttons that call your resume endpoint. Record who approved what and when. Also allow the human to edit the proposal rather than only accept or reject it, and treat silence as rejection after a timeout."
            ],
            code: {
              lang: "python",
              src: [
                "# triage.py part 2: approval gate, routing, wiring and a run",
                "def approve(state: Triage) -> dict:",
                "    # No side effects here: this node re-runs from the top when resumed.",
                "    answer = interrupt({'severity': state['severity'], 'proposal': state['proposal'],",
                "                       'evidence': state['evidence'], 'question': 'Approve? yes/no'})",
                "    return {'approved': str(answer).strip().lower().startswith('y')}",
                "",
                "def route(state: Triage) -> Literal['act', 'report']:",
                "    return 'act' if state.get('approved') else 'report'",
                "",
                "def act(state: Triage) -> dict:",
                "    return {'result': 'DRY RUN, would execute: ' + state['proposal']}   # real tool call goes here",
                "",
                "def report(state: Triage) -> dict:",
                "    return {'result': state.get('result', 'Rejected: no action taken, evidence posted to ticket')}",
                "",
                "b = StateGraph(Triage)",
                "for name, fn in [('gather', gather), ('classify', classify), ('approve', approve), ('act', act), ('report', report)]:",
                "    b.add_node(name, fn)",
                "b.add_edge(START, 'gather'); b.add_edge('gather', 'classify'); b.add_edge('classify', 'approve')",
                "b.add_conditional_edges('approve', route); b.add_edge('act', 'report'); b.add_edge('report', END)",
                "graph = b.compile(checkpointer=InMemorySaver())",
                "",
                "if __name__ == '__main__':",
                "    cfg = {'configurable': {'thread_id': 'INC-1042'}}",
                "    out = graph.invoke({'alert': 'High 5xx rate on checkout'}, cfg)",
                "    print(out['__interrupt__'][0].value)",
                "    final = graph.invoke(Command(resume=input('approve? ')), cfg)",
                "    print(final['severity'], '|', final['result'])"
              ]
            }
          },
          {
            h: "LangChain agents and CrewAI crews",
            p: [
              "When you want a standard tool-calling agent rather than a custom graph, LangChain's create_agent takes a model, a list of tools and a system prompt and returns a runnable agent built on LangGraph, so it supports checkpointers and streaming too. Middleware hooks around model and tool calls add behaviour without rewriting the loop: for example a human-in-the-loop middleware that pauses before named tools, summarisation of long histories, or limits on model and tool calls. For ops this is a quick way to get the safe read-only assistant from the previous lesson with approvals on the few write tools.",
              "CrewAI models work as a team. An Agent has a role, a goal, a backstory (which shapes its prompt), an LLM and tools. A Task has a description, an expected output and an assigned agent, and can take other tasks' outputs as context. A Crew runs tasks with a process: sequential (in order) or hierarchical (a manager agent delegates). Flows add event-driven, deterministic orchestration with state around crews, closer to what LangGraph does. CrewAI is quick for prototypes like investigator plus scribe, but the role-play prompts cost tokens and give you less control over each step, so production ops paths usually need Flows or careful task design.",
              "Whatever the framework, the model provider is configuration. LangChain uses provider:model strings with init_chat_model; CrewAI's LLM class uses provider/model strings through its own provider layer. Ollama works with both for local, offline experiments with no API spend, which is ideal for labs and for sensitive data that must not leave the machine; larger hosted models are usually more reliable at tool calling for real use."
            ],
            code: {
              lang: "python",
              src: [
                "# CrewAI: two agents, two sequential tasks (pip install crewai)",
                "from crewai import Agent, Task, Crew, Process, LLM",
                "",
                "llm = LLM(model='ollama/llama3.2', base_url='http://localhost:11434')",
                "investigator = Agent(role='Incident investigator', llm=llm, allow_delegation=False,",
                "    goal='Find the most likely cause of an alert from the evidence given',",
                "    backstory='A careful SRE who cites evidence and never invents data.')",
                "scribe = Agent(role='Incident scribe', llm=llm,",
                "    goal='Write a clear status update for stakeholders',",
                "    backstory='Writes short, factual updates for non-engineers.')",
                "",
                "investigate = Task(agent=investigator,",
                "    description='Alert: {alert}. Evidence: {evidence}. Give likely cause, confidence, next check.',",
                "    expected_output='Cause, confidence (low/medium/high), one next diagnostic step')",
                "update = Task(agent=scribe, context=[investigate],",
                "    description='Write a three-line status update based on the investigation.',",
                "    expected_output='Three lines: impact, current theory, next update time')",
                "",
                "crew = Crew(agents=[investigator, scribe], tasks=[investigate, update], process=Process.sequential)",
                "print(crew.kickoff(inputs={'alert': 'checkout 5xx at 8 percent',",
                "                          'evidence': 'pods OOMKilled since deploy v2.31'}))"
              ]
            }
          },
          {
            h: "Using MCP tools from frameworks",
            p: [
              "The mcp-servers lesson showed how to expose ops capabilities (read Kubernetes state, query Prometheus, search runbooks) as an MCP server. The payoff is that the same server works from any framework. In LangChain and LangGraph, the MCP adapter client connects to one or more servers over stdio or streamable HTTP, lists their tools and converts them to LangChain tools you pass to create_agent or call from graph nodes. The standalone langchain-mcp-adapters package (MultiServerMCPClient) is being folded into LangChain itself, so check which import your version documents. CrewAI offers an MCP server adapter in crewai-tools and newer releases also let you declare MCP servers directly on an agent.",
              "Treat MCP tools as untrusted code paths with real permissions. Connect only the servers an agent needs, prefer read-only servers, filter the tool list so write tools are not even visible unless the workflow has an approval step, and run servers with their own least-privilege credentials (a read-only kubeconfig, a scoped API token). Tool descriptions and results flow into the prompt, so a malicious or compromised server can attempt prompt injection; pin server versions and review them like any dependency."
            ],
            code: {
              lang: "python",
              src: [
                "# LangChain agent with tools from two MCP servers (pip install langchain langchain-mcp-adapters)",
                "import asyncio",
                "from langchain.agents import create_agent",
                "from langchain_mcp_adapters.client import MultiServerMCPClient",
                "",
                "async def main():",
                "    client = MultiServerMCPClient({",
                "        'k8s':   {'transport': 'stdio', 'command': 'python', 'args': ['k8s_readonly_server.py']},",
                "        'prom':  {'transport': 'streamable_http', 'url': 'http://localhost:8000/mcp'},",
                "    })",
                "    tools = [t for t in await client.get_tools() if not t.name.startswith(('delete', 'scale', 'restart'))]",
                "    agent = create_agent('ollama:llama3.2', tools=tools,",
                "                         system_prompt='You are a read-only SRE assistant. Cite the tool output you used.')",
                "    result = await agent.ainvoke({'messages': [{'role': 'user', 'content': 'Why is checkout erroring?'}]})",
                "    print(result['messages'][-1].content)",
                "",
                "asyncio.run(main())"
              ]
            }
          },
          {
            h: "Tracing, evals, deployment and cost",
            p: [
              "You cannot run what you cannot see. LangSmith is LangChain's tracing and evaluation service: set LANGSMITH_TRACING=true and LANGSMITH_API_KEY and every model call, tool call and graph step is recorded with inputs, outputs, latency and token counts. If you want to stay vendor-neutral or self-hosted, use OpenTelemetry instrumentation (OpenInference or OpenLLMetry instrumentors, following the OpenTelemetry GenAI semantic conventions) and send spans to the same Tempo or Jaeger backend as the rest of your stack, or use a self-hostable LLM observability tool such as Langfuse. CrewAI has its own tracing options and sends anonymous usage telemetry by default; set OTEL_SDK_DISABLED=true to turn that off in locked-down environments.",
              "Evaluate agents like code. Keep a dataset of past incidents with the evidence and the right answer, run the agent against it in CI whenever prompts, models or tools change, and score with exact checks (did it pick the right runbook, did it avoid write tools) plus model-graded checks for free text. Track pass rate, cost and latency per version, and block a release that regresses. Online, sample production traces for human review and feed mistakes back into the dataset.",
              "Deployment is ordinary service work. Package the graph as a container behind an API (FastAPI or the LangGraph server), keep workers stateless with a Postgres checkpointer, and run it on Kubernetes or a container platform with the same secrets, network policy and RBAC discipline as any service; LangChain also sells a managed deployment option. Control cost with hard limits: recursion_limit on graph runs, maximum tool calls per run, token budgets per incident, cheaper models for classification and summarisation with a larger one only for hard reasoning, prompt caching for long static system prompts, and alerts on spend per day."
            ],
            code: {
              lang: "bash",
              src: [
                "# Tracing to LangSmith (hosted)",
                "export LANGSMITH_TRACING=true",
                "export LANGSMITH_API_KEY=your-langsmith-key",
                "export LANGSMITH_PROJECT=ops-triage",
                "",
                "# Cap steps per run so a confused agent cannot loop forever (Python):",
                "#   graph.invoke(inputs, {'configurable': {'thread_id': 'INC-1'}, 'recursion_limit': 15})",
                "",
                "# Durable checkpoints for production (pip install langgraph-checkpoint-postgres):",
                "#   from langgraph.checkpoint.postgres import PostgresSaver",
                "#   with PostgresSaver.from_conn_string(DB_URI) as saver:",
                "#       saver.setup(); graph = builder.compile(checkpointer=saver)",
                "",
                "# CrewAI: disable anonymous telemetry",
                "export OTEL_SDK_DISABLED=true"
              ]
            }
          }
        ],
        cheats: [
          ["StateGraph(State)", "LangGraph builder over a typed shared state"],
          ["add_node / add_edge", "Register a step function / fixed transition between steps"],
          ["add_conditional_edges(node, fn)", "Route to the next node chosen by a function of the state"],
          ["checkpointer + thread_id", "Saves state after every step; needed for interrupts and resume"],
          ["interrupt(payload)", "Pause inside a node and hand the payload to the caller"],
          ["Command(resume=value)", "Resume a paused thread; interrupt() returns value"],
          ["create_agent", "LangChain 1.x prebuilt tool-calling agent with middleware, built on LangGraph"],
          ["init_chat_model('provider:model')", "Provider-agnostic chat model, e.g. ollama:llama3.2"],
          ["Agent / Task / Crew", "CrewAI: role-based agent, unit of work with expected output, team that runs tasks"],
          ["Process.sequential / hierarchical", "CrewAI run order: fixed sequence or manager delegation"],
          ["MultiServerMCPClient.get_tools()", "Load MCP server tools as LangChain tools"],
          ["LANGSMITH_TRACING=true", "Send LangChain and LangGraph traces to LangSmith"]
        ],
        lab: {
          goal: "Build and run the LangGraph incident-triage graph from this lesson with a human approval interrupt, using a local model through Ollama (or any hosted model if you have an API key), and prove that state survives the pause.",
          steps: [
            "Install Ollama, run ollama pull llama3.2, and confirm ollama run llama3.2 \"say ok\" answers. If you prefer a hosted model, skip this and install that provider's LangChain package instead (for example langchain-anthropic or langchain-openai) and set its API key.",
            "Create a virtual environment with Python 3.10 or newer (older Pythons silently get pre-1.0 packages): python3 -m venv .venv, source .venv/bin/activate, then pip install langgraph langchain langchain-ollama. Run pip show langgraph langchain and note the versions.",
            "Save the two code blocks from this lesson as one file triage.py (part 1 then part 2). For a hosted model, export MODEL with a provider:model string your key supports.",
            "Run python triage.py. The first invoke should stop and print the interrupt payload with severity, proposal and evidence. Answer no and confirm the result says no action was taken.",
            "Run it again and answer yes; confirm the result starts with DRY RUN and shows the model's proposal. Add a print at the top of approve, run again, and observe that it prints twice (once before the pause, once on resume), which is why approval nodes must have no side effects.",
            "Show the pause is just saved state: after the first invoke, print graph.get_state(cfg).next (it should be the approve node) and graph.get_state(cfg).values before resuming. Then change the thread id to INC-1043 and show a second incident runs independently.",
            "Optional: export LANGSMITH_TRACING=true with a LangSmith key, or add an OpenTelemetry instrumentor, and look at the trace of one run: which steps called the model, how many tokens, how long the pause lasted."
          ],
          check: "The graph pauses at approve on every run, resumes with Command(resume=...) on the same thread id, takes the act path only when you answer yes, and graph.get_state shows the saved values while paused."
        },
        interview: [
          { q: "When would you use LangGraph instead of a simple agent loop?", a: "When the workflow needs more than call model, run tool, repeat. If I need to pause for human approval and resume later, survive restarts, branch on results, run steps in parallel or keep per-incident state, LangGraph's checkpointed state graph gives me that without writing my own persistence and resume logic. For a short read-only assistant with a few tools, a plain loop or LangChain's create_agent is simpler and easier to debug. I also like that LangGraph lets me keep deterministic steps as plain code and use the model only where judgement is needed, which cuts cost and makes testing easier." },
          { q: "How do human-in-the-loop interrupts work in LangGraph, and what is the gotcha?", a: "Inside a node I call interrupt with a payload describing the decision. The graph stops, the checkpointer saves the state under the thread id, and the caller gets the payload. Later I invoke the graph with the same thread id and Command(resume=decision), and interrupt returns that decision so the node can continue. The gotcha is that the node re-executes from the start on resume, so anything before the interrupt runs twice; I keep approval nodes side-effect free and put the actual change in a following node, and I need a durable checkpointer in production so the pause survives restarts." },
          { q: "How do CrewAI and LangGraph differ, and which would you choose for an ops agent?", a: "CrewAI is organised around role-based agents and tasks run by a crew, which makes multi-agent prototypes quick to write and read, and its Flows add more deterministic orchestration. LangGraph is a lower-level state machine: I define every node and edge, the state shape and the checkpoints, so I get precise control over what the model can do and where humans approve. For an ops agent that can touch production I lean to LangGraph or a plain loop, because control and auditability matter more than speed of prototyping; CrewAI is fine for read-only analysis and report writing." },
          { q: "How would you connect an agent built with a framework to your internal tools safely?", a: "I would expose the tools through MCP servers, so the same tools work across frameworks and clients, and load them with the framework's MCP adapter. Each server runs with its own least-privilege credentials, for example a read-only service account. I filter the tool list per agent so write tools are not even visible unless the workflow has an approval step, log every call with arguments and results, and pin and review server versions, since tool descriptions and outputs end up in the prompt and can carry injection attempts." },
          { q: "How do you monitor and evaluate an agent in production?", a: "I trace every run, either with LangSmith or with OpenTelemetry spans following the GenAI conventions into our normal tracing backend, so I can see each model and tool call, tokens, latency and errors. I keep an evaluation dataset from real incidents and run it in CI whenever prompts, models, tools or framework versions change, scoring both hard checks like never calling write tools without approval and graded answer quality. In production I watch cost per run, step counts, tool error rates and approval rejection rates, and sample traces for human review." },
          { q: "What drives the cost of an agent framework deployment and how do you control it?", a: "Mostly tokens: long system prompts, growing conversation history, verbose tool outputs and extra steps. Multi-agent role-play frameworks multiply this because every agent has its own prompt and context. I cap steps with recursion limits and tool-call limits, trim or summarise tool output before it goes back to the model, use smaller models for classification and summaries, cache static prompts, and set per-incident and per-day budgets with alerts. The runtime itself is cheap; a Postgres database for checkpoints and a few stateless containers are usually enough." }
        ],
        quiz: [
          { q: "What does LangGraph need in order to pause at interrupt() and resume later?", options: ["A GPU", "A checkpointer and a thread id in the run config", "CrewAI installed alongside it", "An MCP server"], answer: 1, why: "Interrupts work by saving state through the checkpointer under a thread id and loading it again on resume. GPUs, CrewAI and MCP are unrelated to pausing." },
          { q: "A node calls restart_service() and then interrupt() to ask for confirmation. After the human approves, what happens?", options: ["restart_service() runs once, before the pause", "restart_service() runs twice, because the node re-runs from the start on resume", "restart_service() never runs", "LangGraph raises an error"], answer: 1, why: "On resume the interrupted node executes again from its first line, so the side effect before interrupt() happens a second time. Put actions in a separate node after the approval, or make them idempotent." },
          { q: "In CrewAI, what is a Task?", options: ["A Python thread", "A unit of work with a description, expected output and an assigned agent", "A Kubernetes Job", "A LangGraph node"], answer: 1, why: "A CrewAI Task describes the work, what good output looks like and which agent does it; tasks can pass outputs to each other as context. The other options are different concepts from other tools." },
          { q: "Which statement about frameworks versus a plain agent loop is most accurate?", options: ["Frameworks are always required for production agents", "A plain loop cannot call tools", "Frameworks help most when you need durable state, approvals, branching and tracing; a simple read-only assistant may not need one", "Frameworks remove the need for least-privilege tools"], answer: 2, why: "Frameworks earn their keep through persistence, interrupts, orchestration and integrations. Plain loops call tools fine and are often enough for simple cases, and no framework replaces least-privilege permissions." }
        ]
      }
    ]
  }
]);
