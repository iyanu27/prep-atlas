window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  id: "m3",
  order: 3,
  title: "Cloud and infrastructure as code",
  blurb: "Learn the AWS building blocks interviewers expect you to know cold, then manage them as reviewed, repeatable code with Terraform and Ansible. You leave able to design a sane network, pick the right managed service, and run infrastructure changes safely through CI.",
  lessons: [
    {
      id: "aws-core",
      title: "AWS core: accounts, IAM, networking and compute",
      mins: 120,
      summary: "You will be able to explain how AWS accounts, IAM and VPC networking fit together, and build a two-tier network with public and private subnets. You will also be able to reason about least privilege, security groups versus NACLs, and how traffic actually leaves a private subnet.",
      sections: [
        {
          h: "Accounts are the strongest boundary you have",
          p: [
            "An AWS account is a hard isolation boundary for resources, permissions and billing. Mature teams use many accounts, not one big one: separate accounts for prod, staging, dev, logging, security tooling and shared networking. A mistake or a breach in dev then cannot touch prod by default.",
            "AWS Organizations groups accounts under a management account and lets you apply Service Control Policies (SCPs). An SCP is a guardrail: it caps what any principal in an account can do, even an admin. It never grants permissions on its own. Common SCPs deny leaving the organization, deny disabling CloudTrail, and deny use of unapproved regions.",
            "IAM Identity Center (formerly AWS SSO) is the modern way for humans to log in. People get short-lived credentials for a role in a given account. Long-lived IAM user access keys for humans are a smell in 2026."
          ],
          list: [
            "Management account: billing and Organizations only, no workloads.",
            "Log archive account: CloudTrail and Config logs, write-only for everyone else.",
            "Workload accounts per environment, often per team.",
            "Control Tower can set up this landing zone for you with sensible defaults."
          ]
        },
        {
          h: "IAM: principals, policies and least privilege",
          p: [
            "A principal is who is asking: an IAM user, a role session, or an AWS service. A policy is a JSON document of Allow and Deny statements over actions, resources and conditions. Evaluation is deny by default; an explicit Deny anywhere always wins over any Allow.",
            "Roles are the workhorse. A role has a trust policy (who may assume it) and permission policies (what it may do once assumed). EC2 instances, Lambda functions, ECS tasks and CI pipelines should all use roles, which hand out temporary credentials that rotate automatically. CI systems like GitHub Actions should assume roles via OIDC federation instead of storing access keys as secrets.",
            "Least privilege means granting only the actions and resources a workload needs, scoped with conditions where you can. Start narrow, use IAM Access Analyzer and CloudTrail to see what is actually used, and tighten over time. Wildcards like Action \"*\" on Resource \"*\" belong only to break-glass admin roles."
          ],
          code: {
            lang: "json",
            src: [
              "{",
              "  \"Version\": \"2012-10-17\",",
              "  \"Statement\": [",
              "    {",
              "      \"Sid\": \"ReadOneBucketPrefix\",",
              "      \"Effect\": \"Allow\",",
              "      \"Action\": [\"s3:GetObject\"],",
              "      \"Resource\": \"arn:aws:s3:::acme-reports/exports/*\"",
              "    },",
              "    {",
              "      \"Sid\": \"ListOnlyThatPrefix\",",
              "      \"Effect\": \"Allow\",",
              "      \"Action\": \"s3:ListBucket\",",
              "      \"Resource\": \"arn:aws:s3:::acme-reports\",",
              "      \"Condition\": { \"StringLike\": { \"s3:prefix\": [\"exports/*\"] } }",
              "    }",
              "  ]",
              "}"
            ]
          }
        },
        {
          h: "VPC: subnets, route tables, IGW and NAT",
          p: [
            "A VPC is your private network in one region, defined by a CIDR block such as 10.0.0.0/16. You carve it into subnets, and each subnet lives in exactly one Availability Zone. Whether a subnet is public or private is decided only by its route table, not by a checkbox.",
            "A public subnet has a route 0.0.0.0/0 to an Internet Gateway (IGW). Instances there can be reached from the internet if they have a public IP and the security group allows it. A private subnet has no route to the IGW. For outbound internet access (patches, external APIs) it routes 0.0.0.0/0 to a NAT Gateway that sits in a public subnet.",
            "Put a NAT Gateway in each AZ if you want AZ failure isolation; one shared NAT is cheaper but becomes a cross-AZ single point of failure. NAT Gateways also charge per GB processed, so use VPC endpoints for S3 and DynamoDB (gateway endpoints, free) and for other AWS APIs (interface endpoints) to cut cost and keep traffic off the internet."
          ],
          list: [
            "Typical layout: public subnets for load balancers and NAT, private subnets for apps, isolated subnets for databases.",
            "Plan CIDRs up front so VPCs do not overlap; peering and Transit Gateway need non-overlapping ranges.",
            "AWS reserves 5 IP addresses in every subnet."
          ]
        },
        {
          h: "Security groups versus NACLs",
          p: [
            "Security groups attach to network interfaces (instances, load balancers, RDS). They are stateful: if inbound traffic is allowed, the reply is allowed automatically. They only have allow rules, and a rule can reference another security group, which is how you say \"the app tier may reach the database on 5432\" without hard-coding IPs.",
            "Network ACLs attach to subnets. They are stateless, so you must allow return traffic explicitly, usually on ephemeral ports 1024-65535. They support both allow and deny rules, evaluated in numbered order, first match wins. Most teams leave NACLs at the default allow-all and do real filtering with security groups, using NACLs only for coarse subnet-wide denies."
          ]
        },
        {
          h: "EC2, S3, regions and AZs",
          p: [
            "A region is a geographic area with several Availability Zones; an AZ is one or more isolated data centres with independent power and networking. Spread anything that must stay up across at least two AZs. Some services are global (IAM, Route 53, CloudFront), most are regional.",
            "EC2 gives you virtual machines. Know the choices: instance family (general, compute, memory optimized, Graviton ARM for price-performance), purchase model (on-demand, Savings Plans, Spot for interruptible work), and Auto Scaling groups with launch templates for self-healing fleets. Require IMDSv2 on every instance; it uses a session token that blocks the classic SSRF attack against the metadata endpoint. Use SSM Session Manager instead of opening port 22.",
            "S3 is object storage with eleven nines of durability. New buckets block public access and encrypt objects by default. Use bucket policies for cross-account access, versioning plus lifecycle rules for retention and cost, and treat a bucket name as globally unique and public knowledge."
          ]
        },
        {
          h: "Driving it from the CLI",
          p: [
            "The AWS CLI v2 is how you script, inspect and debug. Configure named profiles, ideally backed by IAM Identity Center, and always confirm who you are before doing anything destructive. The --query flag uses JMESPath to trim output so you can read it or pipe it."
          ],
          code: {
            lang: "bash",
            src: [
              "# Log in via IAM Identity Center and check identity",
              "aws configure sso --profile dev",
              "aws sso login --profile dev",
              "aws sts get-caller-identity --profile dev",
              "",
              "# List running instances with just ID, type and private IP",
              "aws ec2 describe-instances --profile dev \\",
              "  --filters Name=instance-state-name,Values=running \\",
              "  --query 'Reservations[].Instances[].[InstanceId,InstanceType,PrivateIpAddress]' \\",
              "  --output table",
              "",
              "# Shell into an instance without SSH or a bastion",
              "aws ssm start-session --target i-0123456789abcdef0 --profile dev",
              "",
              "# Check which route table a subnet uses",
              "aws ec2 describe-route-tables --filters Name=association.subnet-id,Values=subnet-0abc"
            ]
          }
        }
      ],
      cheats: [
        ["SCP", "Organization guardrail that caps permissions in member accounts; never grants anything"],
        ["IAM role", "Identity with temporary credentials, assumed by services, users or CI via a trust policy"],
        ["Explicit Deny", "Always overrides any Allow during policy evaluation"],
        ["Public subnet", "Subnet whose route table sends 0.0.0.0/0 to an Internet Gateway"],
        ["NAT Gateway", "Lets private subnets make outbound connections; lives in a public subnet; billed per hour and per GB"],
        ["Security group", "Stateful, allow-only firewall on an ENI; can reference other security groups"],
        ["NACL", "Stateless, ordered allow/deny rules on a subnet; needs explicit return traffic rules"],
        ["Gateway endpoint", "Free private route to S3 or DynamoDB without NAT"],
        ["IMDSv2", "Token-based instance metadata; set HttpTokens=required to block SSRF credential theft"],
        ["aws sts get-caller-identity", "Shows which account and principal your credentials belong to"],
        ["SSM Session Manager", "Audited shell access with no open inbound ports or SSH keys"]
      ],
      lab: {
        goal: "Build a two-AZ VPC with public and private subnets using LocalStack (free, local) or the AWS free tier, and prove the routing works as designed.",
        steps: [
          "Start LocalStack: docker run -d -p 4566:4566 localstack/localstack, then alias awsl='aws --endpoint-url http://localhost:4566 --region us-east-1' (or use a real sandbox account and skip the alias).",
          "Create the VPC: awsl ec2 create-vpc --cidr-block 10.0.0.0/16 and note the VpcId.",
          "Create four subnets: 10.0.1.0/24 and 10.0.2.0/24 as public in two AZs, 10.0.11.0/24 and 10.0.12.0/24 as private, using awsl ec2 create-subnet --vpc-id VPC --cidr-block CIDR --availability-zone us-east-1a.",
          "Create and attach an Internet Gateway: awsl ec2 create-internet-gateway, then awsl ec2 attach-internet-gateway --internet-gateway-id IGW --vpc-id VPC.",
          "Create a public route table, add a default route: awsl ec2 create-route --route-table-id RTB --destination-cidr-block 0.0.0.0/0 --gateway-id IGW, and associate it with both public subnets.",
          "Create a security group for an app tier and another for a database tier; allow 5432 on the database group only from the app group using --source-group.",
          "Inspect the result with awsl ec2 describe-route-tables --query 'RouteTables[].{id:RouteTableId,routes:Routes}' and write down why each subnet is public or private."
        ],
        check: "describe-route-tables shows the public route table with a 0.0.0.0/0 route to the IGW associated only with the public subnets, the private subnets use the main route table with only the local route, and the database security group's ingress rule references the app security group ID rather than a CIDR."
      },
      interview: [
        {
          q: "How would you structure AWS accounts for a growing company?",
          a: "I would use AWS Organizations with a management account that runs no workloads, a log archive account, a security tooling account, and separate workload accounts per environment, often per team or product. SCPs enforce guardrails such as region restrictions and protecting CloudTrail. Humans log in via IAM Identity Center with short-lived role sessions. The trade-off is more cross-account plumbing (networking, IAM trust), but blast radius and billing clarity improve a lot, and Control Tower or account vending automation keeps the overhead manageable."
        },
        {
          q: "What is the difference between a security group and a NACL?",
          a: "A security group is a stateful, allow-only firewall attached to an ENI, so return traffic is automatic and rules can reference other security groups. A NACL is stateless and attached to a subnet, with numbered allow and deny rules, so you must open ephemeral ports for replies. I do nearly all filtering with security groups because they follow the workload and express intent like app-to-db. I use NACLs only for blunt subnet-wide denies, such as blocking a known bad CIDR, because stateless rules are easy to get wrong."
        },
        {
          q: "An instance in a private subnet cannot reach the internet to download packages. How do you debug it?",
          a: "First I check the subnet's route table for a 0.0.0.0/0 route to a NAT Gateway, and that the NAT Gateway is in a public subnet whose route table points at an IGW. Then I check the instance security group egress rules and the NACLs on both subnets, remembering NACLs need return traffic on ephemeral ports. I confirm DNS resolution works in the VPC settings. VPC Reachability Analyzer can trace the path and name the blocking component. If the target is an AWS service, I would rather add a VPC endpoint than rely on NAT."
        },
        {
          q: "How do you give an application running on EC2 access to S3 securely?",
          a: "Attach an IAM role through an instance profile with a policy scoped to the specific bucket and prefix and only the actions needed. The SDK picks up temporary credentials from the metadata service automatically, so there are no keys on disk. I enforce IMDSv2 so an SSRF bug cannot easily steal those credentials. Optionally I add a gateway endpoint for S3 and a bucket policy that requires access through that endpoint, which keeps traffic private and limits where the data can be read from."
        },
        {
          q: "Why is one NAT Gateway for the whole VPC a risk, and what does fixing it cost?",
          a: "A NAT Gateway is zonal. If all private subnets route through one in AZ a and that AZ fails, every private subnet loses outbound access, even in healthy AZs. It also adds cross-AZ data charges. One NAT per AZ, with each AZ's private route table pointing at its local NAT, fixes both, at the price of more hourly NAT charges. For dev environments one NAT is often an acceptable trade; for prod I pay for one per AZ and reduce data costs with VPC endpoints."
        }
      ],
      quiz: [
        {
          q: "What makes a subnet public in AWS?",
          options: ["It has the public flag enabled at creation", "Its route table has a default route to an Internet Gateway", "It contains a NAT Gateway", "Its NACL allows 0.0.0.0/0 inbound"],
          answer: 1,
          why: "Public versus private is purely a routing decision: a route to an IGW. There is no public flag, a NAT Gateway lives in a public subnet but does not define it, and NACLs filter traffic but do not provide a path to the internet."
        },
        {
          q: "An SCP allows only ec2:* in an account. An IAM user there has AdministratorAccess. What can the user do?",
          options: ["Everything, because AdministratorAccess wins", "Nothing, because SCPs replace IAM policies", "Only EC2 actions", "Only actions listed in both the SCP and a resource policy"],
          answer: 2,
          why: "Effective permissions are the intersection of what the SCP permits and what IAM grants. The SCP caps the user to EC2 even though the identity policy is broader. SCPs never grant on their own, and resource policies are not required here."
        },
        {
          q: "Which statement about security groups is correct?",
          options: ["They are stateless and need ephemeral port rules", "They support explicit deny rules", "They are stateful and can reference other security groups as sources", "They attach to subnets"],
          answer: 2,
          why: "Security groups are stateful, allow-only, attach to ENIs and can use another security group as a source. The other options describe NACLs."
        },
        {
          q: "Why should you require IMDSv2 on EC2 instances?",
          options: ["It makes the metadata service faster", "It requires a session token obtained via a PUT, which blocks simple SSRF credential theft", "It encrypts EBS volumes", "It is needed for Graviton instances"],
          answer: 1,
          why: "IMDSv2 requires a token from a PUT request with a hop limit, which a typical SSRF bug that only issues GET requests cannot obtain. It does not affect speed, encryption or instance architecture."
        }
      ]
    },
    {
      id: "aws-managed-services",
      title: "AWS managed platforms and when to use each",
      mins: 110,
      summary: "You will be able to choose between ECS, EKS, Lambda and App Runner for a given workload and defend the choice. You will also know the managed data, messaging, edge, secrets and monitoring services that make up a typical production stack, and the main failure modes of each.",
      sections: [
        {
          h: "Choosing where code runs: ECS, EKS, Lambda, App Runner",
          p: [
            "All four run your code without you managing hypervisors, but they differ in control, operational load and cost shape. The right answer depends on team skills, workload shape and how much portability you need. Interviewers want to hear the trade-off, not a favourite.",
            "Fargate is a launch type for both ECS and EKS that removes the need to manage EC2 nodes. You pay per vCPU and GB of memory per second. It costs more per unit than well-packed EC2 nodes but removes patching and capacity planning."
          ],
          list: [
            "ECS: AWS-native container orchestrator. Simple, deeply integrated with IAM, ALB and CloudWatch, no control plane fee. Best default for teams that just want to run containers on AWS.",
            "EKS: managed Kubernetes. Portable APIs, a huge ecosystem (Helm, operators, Argo CD), but more moving parts and a per-cluster fee. Pick it when you need Kubernetes features or multi-cloud consistency and have the people to run it.",
            "Lambda: functions triggered by events, billed per request and per millisecond. Great for spiky, event-driven or glue work. Limits: 15 minute max run, cold starts, concurrency quotas, harder local testing.",
            "App Runner: point it at an image or repo and get an HTTPS service with autoscaling. Fastest path for simple web services, least control over networking and runtime tuning."
          ]
        },
        {
          h: "Managed data: RDS, Aurora and ElastiCache",
          p: [
            "RDS runs PostgreSQL, MySQL and others for you: backups, patching, Multi-AZ failover. Multi-AZ keeps a synchronous standby in another AZ for availability; read replicas are asynchronous copies for read scaling and are a different thing. Know that distinction cold.",
            "Aurora is AWS's rebuilt storage layer under PostgreSQL or MySQL compatible engines. Storage is replicated six ways across three AZs, failover is usually faster, and up to 15 low-lag replicas share the same storage. Aurora Serverless v2 scales capacity in fine steps for variable load. It costs more than plain RDS at steady low load.",
            "ElastiCache runs Redis-compatible engines (Redis OSS or Valkey) or Memcached for caching and sessions. A cache is not a source of truth: plan for eviction, cold caches after failover, and the thundering herd when a hot key expires."
          ]
        },
        {
          h: "Messaging: SQS, SNS and EventBridge",
          p: [
            "SQS is a durable queue. Consumers poll, process and delete. Standard queues are at-least-once with best-effort ordering, so consumers must be idempotent; FIFO queues give ordering within a message group and deduplication at lower throughput. The visibility timeout must exceed processing time, and a dead-letter queue catches poison messages after N receives.",
            "SNS is pub/sub fan-out: one message pushed to many subscribers such as SQS queues, Lambda or HTTPS endpoints. The classic pattern is SNS to several SQS queues, so each consumer has its own buffer and retry.",
            "EventBridge is an event bus with content-based routing rules, schema registry, archives and replay, plus native events from AWS services and SaaS partners. Use it when routing logic belongs in configuration and many producers and consumers evolve independently."
          ]
        },
        {
          h: "Traffic in: ALB, NLB, Route 53 and CloudFront",
          p: [
            "ALB is a layer 7 load balancer: HTTP and HTTPS, host and path routing, gRPC, WebSockets, OIDC auth, and integration with WAF. NLB is layer 4: TCP, UDP and TLS, very high throughput, static IPs per AZ and source IP preservation. Choose ALB for web apps and APIs, NLB for non-HTTP protocols, extreme throughput or when clients need fixed IPs.",
            "Route 53 is DNS with health checks and routing policies: simple, weighted (canaries), latency-based, failover and geolocation. Alias records point at AWS resources like an ALB or CloudFront at no query cost, and work at the zone apex.",
            "CloudFront is the CDN. It caches at edge locations, terminates TLS close to users, shields origins, and fronts S3 privately using Origin Access Control. Cache keys and TTLs are where most bugs live: forward only the headers, cookies and query strings that actually change the response."
          ]
        },
        {
          h: "Secrets and config: Secrets Manager versus SSM Parameter Store",
          p: [
            "Secrets Manager stores secrets encrypted with KMS, supports automatic rotation (built-in for RDS and others) and cross-account access via resource policies. It charges per secret per month plus API calls.",
            "SSM Parameter Store holds config and secrets as plain String or KMS-encrypted SecureString values in a path hierarchy. Standard parameters are free. Use it for config and simple secrets; use Secrets Manager when you need rotation. Either way, fetch at runtime or inject via ECS task definitions and Kubernetes external secrets operators, and never bake secrets into images or Terraform state where avoidable."
          ]
        },
        {
          h: "Observability with CloudWatch",
          p: [
            "CloudWatch collects metrics, logs and alarms. Every service publishes default metrics; you add custom metrics, or emit structured JSON logs and use the Embedded Metric Format to derive metrics from logs. Logs Insights gives you a query language for ad hoc investigation.",
            "Alarm on symptoms users feel: ALB 5xx rate, p99 latency, SQS ApproximateAgeOfOldestMessage, Lambda errors and throttles. Set log retention on every log group, because the default is to keep logs forever and the bill grows silently. Container Insights and X-Ray or OpenTelemetry fill in container and tracing views."
          ],
          code: {
            lang: "bash",
            src: [
              "# Alarm when the oldest SQS message is older than 5 minutes",
              "aws cloudwatch put-metric-alarm \\",
              "  --alarm-name orders-queue-backlog \\",
              "  --namespace AWS/SQS --metric-name ApproximateAgeOfOldestMessage \\",
              "  --dimensions Name=QueueName,Value=orders \\",
              "  --statistic Maximum --period 60 --evaluation-periods 5 \\",
              "  --threshold 300 --comparison-operator GreaterThanThreshold \\",
              "  --alarm-actions arn:aws:sns:us-east-1:111122223333:oncall",
              "",
              "# Stop paying to keep logs forever",
              "aws logs put-retention-policy --log-group-name /ecs/orders --retention-in-days 30",
              "",
              "# Read a secret at runtime",
              "aws secretsmanager get-secret-value --secret-id prod/orders/db --query SecretString --output text"
            ]
          }
        }
      ],
      cheats: [
        ["ECS + Fargate", "AWS-native containers without managing nodes; simplest container default"],
        ["EKS", "Managed Kubernetes control plane; portability and ecosystem at higher operational cost"],
        ["Lambda", "Event-driven functions, per-ms billing, 15 minute limit, cold starts"],
        ["RDS Multi-AZ", "Synchronous standby for failover, not for read scaling"],
        ["Read replica", "Asynchronous copy for scaling reads; can lag"],
        ["SQS visibility timeout", "How long a received message stays hidden; must exceed processing time"],
        ["Dead-letter queue", "Where messages go after maxReceiveCount failed attempts"],
        ["SNS to SQS fan-out", "One publish, many independent buffered consumers"],
        ["ALB vs NLB", "Layer 7 HTTP routing vs layer 4 TCP/UDP with static IPs"],
        ["Route 53 alias", "Free DNS record pointing at AWS resources, works at zone apex"],
        ["Secrets Manager", "KMS-encrypted secrets with built-in rotation"],
        ["Log retention", "Set it on every log group; default is never expire"]
      ],
      lab: {
        goal: "Use LocalStack to build an SNS to SQS fan-out with a dead-letter queue, and watch a poison message land in the DLQ.",
        steps: [
          "Start LocalStack: docker run -d -p 4566:4566 localstack/localstack and alias awsl='aws --endpoint-url http://localhost:4566 --region us-east-1'.",
          "Create queues: awsl sqs create-queue --queue-name orders-dlq and awsl sqs create-queue --queue-name orders; get the DLQ ARN with awsl sqs get-queue-attributes --queue-url URL --attribute-names QueueArn.",
          "Attach a redrive policy so 2 failed receives send messages to the DLQ: awsl sqs set-queue-attributes --queue-url ORDERS_URL --attributes '{\"RedrivePolicy\":\"{\\\"deadLetterTargetArn\\\":\\\"DLQ_ARN\\\",\\\"maxReceiveCount\\\":\\\"2\\\"}\",\"VisibilityTimeout\":\"5\"}'.",
          "Create a topic and subscribe the queue: awsl sns create-topic --name order-events, then awsl sns subscribe --topic-arn TOPIC_ARN --protocol sqs --notification-endpoint ORDERS_QUEUE_ARN.",
          "Publish: awsl sns publish --topic-arn TOPIC_ARN --message '{\"orderId\":42}'.",
          "Simulate a failing consumer: run awsl sqs receive-message --queue-url ORDERS_URL three times, waiting 6 seconds between calls and never deleting the message.",
          "Check the DLQ: awsl sqs receive-message --queue-url DLQ_URL."
        ],
        check: "The message first appears in the orders queue wrapped in an SNS envelope, reappears after each visibility timeout, and after the second failed receive it is returned from the DLQ instead of the main queue."
      },
      interview: [
        {
          q: "When would you choose ECS over EKS?",
          a: "I choose ECS when the team wants to run containers on AWS with minimal platform work: no control plane fee, no cluster upgrades every few months, and native IAM roles per task and ALB integration. EKS makes sense when we need Kubernetes-specific tooling like operators, Argo CD or service meshes, want portability across clouds or on-prem, or already have Kubernetes skills. The real cost of EKS is people time for upgrades, add-ons and security hardening. For a small team shipping a few services, ECS on Fargate usually wins."
        },
        {
          q: "Explain RDS Multi-AZ versus read replicas.",
          a: "Multi-AZ keeps a synchronously replicated standby in another AZ and fails over automatically, usually within a minute or two, by flipping the DNS endpoint. The standby does not serve reads in the classic setup, so it is purely for availability. Read replicas are asynchronous, can lag, serve read traffic and can be promoted manually, including across regions for DR. You often use both: Multi-AZ for the primary and replicas for read scaling, with the app aware that replica reads may be slightly stale."
        },
        {
          q: "A consumer processes the same SQS message twice. Is that a bug in SQS?",
          a: "No. Standard queues guarantee at-least-once delivery, so duplicates are expected, and they also happen if processing takes longer than the visibility timeout and the message reappears. The fix is to make the consumer idempotent, for example by recording processed message or business IDs with a conditional write. I would also set the visibility timeout above the worst-case processing time or extend it during long work. FIFO queues offer deduplication within a five minute window but trade off throughput and still benefit from idempotent consumers."
        },
        {
          q: "When is Lambda the wrong choice?",
          a: "Lambda is a poor fit for long-running work beyond 15 minutes, steady high-throughput services where always-on containers are cheaper, latency-critical paths that cannot tolerate cold starts without paying for provisioned concurrency, and workloads that hold many database connections unless you add RDS Proxy. It also complicates local testing and observability across many small functions. It shines for event glue, spiky traffic and scheduled jobs, where paying nothing at idle matters."
        },
        {
          q: "Secrets Manager or Parameter Store?",
          a: "Parameter Store is great for configuration and simple secrets: free for standard parameters, hierarchical paths, and SecureString with KMS. Secrets Manager costs per secret but adds managed rotation, especially for RDS credentials, cross-account resource policies and replication across regions. I default to Parameter Store for config and use Secrets Manager for credentials that should rotate. In both cases workloads read via their IAM role at runtime, and access is scoped per path or per secret."
        }
      ],
      quiz: [
        {
          q: "Which load balancer should front a TCP-based game server that needs static IP addresses?",
          options: ["Application Load Balancer", "Network Load Balancer", "CloudFront", "Classic Load Balancer"],
          answer: 1,
          why: "NLB works at layer 4 for TCP and UDP and provides a static IP per AZ. ALB is HTTP-only layer 7 without static IPs, CloudFront is a CDN, and Classic is legacy."
        },
        {
          q: "Messages keep reappearing in an SQS queue while still being processed. What is the most likely cause?",
          options: ["The queue is FIFO", "The visibility timeout is shorter than processing time", "The DLQ is missing", "Long polling is enabled"],
          answer: 1,
          why: "If processing takes longer than the visibility timeout, the message becomes visible again and another consumer receives it. FIFO, DLQs and long polling do not cause that behaviour."
        },
        {
          q: "What does RDS Multi-AZ primarily provide?",
          options: ["Read scaling", "Cross-region disaster recovery", "Automatic failover to a synchronous standby", "Lower storage cost"],
          answer: 2,
          why: "Multi-AZ is for availability via a synchronous standby and automatic failover. Read scaling and cross-region DR are what read replicas are for, and Multi-AZ costs more, not less."
        },
        {
          q: "You need to fan out one order event to billing, shipping and analytics, each retrying independently. Which design fits best?",
          options: ["SNS topic with an SQS queue per consumer", "One SQS queue read by all three services", "Three Lambda functions polling the same queue", "Write the event to S3 and have each service list the bucket"],
          answer: 0,
          why: "SNS fans out a copy to each subscribed queue, so each consumer has its own buffer, retries and DLQ. A single shared queue delivers each message to only one consumer, and polling S3 is slow and fragile."
        }
      ]
    },
    {
      id: "terraform",
      title: "Terraform: infrastructure as reviewed code",
      mins: 150,
      summary: "You will be able to write Terraform with providers, resources, data sources, variables and outputs, store state remotely with locking, and package reusable modules. You will also know how to run plan and apply safely in CI, import existing resources, handle drift and avoid the mistakes that cause outages.",
      sections: [
        {
          h: "The model: desired state, a plan, and a state file",
          p: [
            "Terraform reads your .tf files (desired state), compares them with the state file (what it believes it manages) and refreshes against real APIs, then produces a plan of creates, updates and destroys. Apply executes that plan through providers, which are plugins that talk to AWS, GCP, Kubernetes, GitHub and hundreds more.",
            "Resources are things Terraform owns and manages through their lifecycle. Data sources only read existing things, such as the latest AMI or a VPC owned by another team. Terraform builds a dependency graph from references between them and runs independent operations in parallel.",
            "Pin versions. Declare required_version for Terraform itself and required_providers with version constraints, and commit the .terraform.lock.hcl file so every machine and CI run uses the same provider builds. OpenTofu is a compatible open-source fork with the same workflow."
          ],
          code: {
            lang: "hcl",
            src: [
              "terraform {",
              "  required_version = \">= 1.6\"",
              "  required_providers {",
              "    aws = {",
              "      source  = \"hashicorp/aws\"",
              "      version = \"~> 5.0\"",
              "    }",
              "  }",
              "}",
              "",
              "provider \"aws\" {",
              "  region = var.region",
              "  default_tags { tags = { owner = \"platform\", managed_by = \"terraform\" } }",
              "}",
              "",
              "# Data source: read, do not manage",
              "data \"aws_ami\" \"al2023\" {",
              "  most_recent = true",
              "  owners      = [\"amazon\"]",
              "  filter {",
              "    name   = \"name\"",
              "    values = [\"al2023-ami-*-x86_64\"]",
              "  }",
              "}"
            ]
          }
        },
        {
          h: "Variables, outputs, locals and meta-arguments",
          p: [
            "Variables are module inputs with a type, an optional default, a description and validation blocks. Mark sensitive values with sensitive = true so they are redacted from plan output, but remember they are still stored in plain text in state. Locals are computed names inside a module. Outputs expose values to callers or to other stacks.",
            "count and for_each create multiple instances of a resource. Prefer for_each over a map or set: instances are keyed by name, so removing one item does not shift indexes and recreate everything after it, which is the classic count bug. The lifecycle block offers prevent_destroy, create_before_destroy and ignore_changes for fields managed elsewhere."
          ],
          code: {
            lang: "hcl",
            src: [
              "variable \"buckets\" {",
              "  type        = map(object({ versioning = bool }))",
              "  description = \"Buckets to create, keyed by short name\"",
              "}",
              "",
              "variable \"env\" {",
              "  type = string",
              "  validation {",
              "    condition     = contains([\"dev\", \"staging\", \"prod\"], var.env)",
              "    error_message = \"env must be dev, staging or prod.\"",
              "  }",
              "}",
              "",
              "resource \"aws_s3_bucket\" \"this\" {",
              "  for_each = var.buckets",
              "  bucket   = \"acme-${var.env}-${each.key}\"",
              "  lifecycle { prevent_destroy = true }",
              "}",
              "",
              "output \"bucket_arns\" {",
              "  value = { for k, b in aws_s3_bucket.this : k => b.arn }",
              "}"
            ]
          }
        },
        {
          h: "State: remote backends, locking and blast radius",
          p: [
            "State maps your configuration to real resource IDs and caches attributes. Lose it and Terraform forgets what it owns; corrupt it and it may try to recreate production. Never keep team state on a laptop or in git: it holds secrets and cannot be safely shared.",
            "Use a remote backend. On AWS that is an S3 bucket with versioning and encryption, with locking via S3 native lock files (use_lockfile = true, available since Terraform 1.10) or the older DynamoDB table approach. Locking stops two applies writing state at once. Terraform Cloud, HCP Terraform and GCS backends lock too.",
            "Split state by blast radius and change rate: networking, data stores and each application in separate stacks, per environment. Small states plan faster and limit damage. Share values between stacks with outputs read via terraform_remote_state or, better, data sources and SSM parameters, so consumers do not need read access to the whole producer state."
          ],
          code: {
            lang: "hcl",
            src: [
              "terraform {",
              "  backend \"s3\" {",
              "    bucket       = \"acme-tfstate-prod\"",
              "    key          = \"network/terraform.tfstate\"",
              "    region       = \"us-east-1\"",
              "    encrypt      = true",
              "    use_lockfile = true   # S3-native locking, Terraform 1.10+",
              "  }",
              "}"
            ]
          }
        },
        {
          h: "Modules and environments: workspaces versus separate state",
          p: [
            "A module is any directory of .tf files; the root module is where you run commands. Reusable child modules take variables and return outputs. Keep them focused (a VPC, a service, a bucket with sane defaults), version them with git tags or a registry, and pin versions in callers so a module change does not silently roll out everywhere.",
            "CLI workspaces give one configuration several state files. They suit short-lived copies like per-branch test stacks. For dev, staging and prod most teams prefer separate directories or separate state keys, each calling the same modules with different tfvars, ideally in separate AWS accounts with separate credentials. That makes the environment explicit in the code path and in review, and stops a wrong workspace selection from hitting prod."
          ],
          list: [
            "live/prod/network, live/prod/app, live/staging/... each with its own backend key.",
            "modules/vpc, modules/ecs-service versioned and called with source = \"git::https://...?ref=v1.4.0\".",
            "Tools like Terragrunt or Terramate reduce boilerplate across many stacks."
          ]
        },
        {
          h: "Plan and apply in CI, import and drift",
          p: [
            "The safe workflow is: open a PR, CI runs fmt -check, validate, a linter such as tflint, a policy or security scanner such as Checkov, Trivy or OPA, then terraform plan -out=tfplan and posts the plan to the PR. After review and merge, CI applies exactly that saved plan, or re-plans and applies with the same reviewed code. CI authenticates to AWS via OIDC role assumption; a read-only role for plan, a write role for apply on the main branch only.",
            "Import brings existing resources under management. Terraform 1.5+ has import blocks you can plan and review, and terraform plan -generate-config-out can draft the resource code for you. Clean up the generated code, then plan until it shows no changes.",
            "Drift is when reality diverges from code, usually from console click-ops. Detect it with scheduled plan -detailed-exitcode runs (exit code 2 means changes) and alert. Then either revert the manual change by applying, or codify it. Use terraform apply -refresh-only to accept outside changes into state without changing infrastructure."
          ],
          code: {
            lang: "bash",
            src: [
              "terraform fmt -check -recursive",
              "terraform init -input=false",
              "terraform validate",
              "terraform plan -input=false -out=tfplan",
              "terraform show -no-color tfplan > plan.txt   # attach to PR",
              "terraform apply -input=false tfplan           # after approval",
              "",
              "# Drift check on a schedule: exit 0 no changes, 1 error, 2 drift",
              "terraform plan -detailed-exitcode -lock=false",
              "",
              "# Refactor without destroying: prefer moved blocks in code",
              "terraform state list",
              "terraform state mv aws_s3_bucket.logs 'aws_s3_bucket.this[\"logs\"]'"
            ]
          }
        },
        {
          h: "Common mistakes that cause outages",
          p: [
            "Most Terraform incidents are not provider bugs. They are process gaps: nobody read the plan, two people applied at once, or a rename looked harmless. Treat any plan line that says destroy or forces replacement on a stateful resource as a stop sign."
          ],
          list: [
            "Renaming a resource or switching count to for_each without a moved block, which destroys and recreates it.",
            "Applying from laptops with personal credentials instead of from CI.",
            "Local or unlocked state, then losing or clobbering it.",
            "Huge monolithic state: slow plans, wide blast radius, lock contention.",
            "Secrets in tfvars committed to git, or forgetting that state stores secrets in plain text.",
            "Unpinned providers or modules, so a new release changes behaviour mid-week.",
            "Running terraform force-unlock while another apply is genuinely still running."
          ]
        }
      ],
      cheats: [
        ["terraform init", "Download providers and modules, configure the backend"],
        ["terraform plan -out=tfplan", "Compute and save the change set for review"],
        ["terraform apply tfplan", "Apply exactly the saved, reviewed plan"],
        ["required_providers", "Pin provider sources and versions; commit .terraform.lock.hcl"],
        ["for_each", "Create keyed instances; safer than count when items change"],
        ["moved block", "Rename or refactor addresses without destroy and recreate"],
        ["import block", "Adopt existing resources through a reviewable plan (1.5+)"],
        ["plan -detailed-exitcode", "Exit 2 when changes exist; use for drift detection"],
        ["apply -refresh-only", "Update state to match reality without changing infrastructure"],
        ["use_lockfile = true", "S3 backend native state locking (1.10+)"],
        ["terraform force-unlock ID", "Release a stale lock; only after confirming no run is active"],
        ["lifecycle prevent_destroy", "Fail any plan that would destroy the resource"]
      ],
      lab: {
        goal: "Manage a local Docker container and an nginx image with Terraform on your laptop, refactor it safely with a moved block, and detect drift.",
        steps: [
          "Create a folder with main.tf declaring required_providers docker = { source = \"kreuzwerker/docker\", version = \"~> 3.0\" }, a docker_image resource for nginx:1.27 and a docker_container named web mapping internal port 80 to external 8080.",
          "Run terraform init, terraform plan -out=tfplan and terraform apply tfplan, then curl http://localhost:8080 to see the nginx page.",
          "Rename the container resource address from web to frontend in code and run terraform plan: note it wants to destroy and create.",
          "Add a moved block with from = docker_container.web and to = docker_container.frontend on separate lines, then plan again; it should now show no destroy.",
          "Cause drift: docker rm -f the container by hand, then run terraform plan -detailed-exitcode and echo $? to see exit code 2.",
          "Run terraform apply to restore it, then terraform state list and terraform output to inspect state.",
          "Finish with terraform destroy."
        ],
        check: "After adding the moved block the plan shows 0 to destroy, the drift check returns exit code 2 after manual deletion, and after apply curl http://localhost:8080 works again."
      },
      interview: [
        {
          q: "What is Terraform state and how do you manage it in a team?",
          a: "State maps resources in code to real object IDs and caches their attributes, so Terraform can calculate diffs and dependencies. In a team I store it in a remote backend such as S3 with versioning, encryption and locking, and restrict access because state contains secrets in plain text. I split state by environment and component to keep blast radius and plan time small. Only CI applies, so there is one path to change and one audit trail."
        },
        {
          q: "Workspaces or separate directories for dev, staging and prod?",
          a: "For long-lived environments I prefer separate directories or root modules per environment calling shared versioned modules, with separate backends and ideally separate AWS accounts and credentials. The environment is then visible in the path and the PR, and promotion is an explicit change. Workspaces share one config and backend and rely on selecting the right workspace, which is easy to get wrong and makes per-environment differences awkward. Workspaces are fine for ephemeral copies like per-PR test stacks."
        },
        {
          q: "Someone changed a security group in the console. How do you handle it?",
          a: "A scheduled plan with -detailed-exitcode should catch the drift and alert. I find out why the change was made: if it was an emergency fix that should stay, I codify it in Terraform and apply so code matches; if it was a mistake, I apply to revert it. If outside changes are legitimate and owned elsewhere, I may use ignore_changes on those attributes. Longer term I reduce console write access in prod so changes go through PRs."
        },
        {
          q: "How would you run Terraform in CI/CD safely?",
          a: "On pull requests CI runs fmt, validate, tflint and a policy scanner, then plan with a read-only role and posts the plan to the PR. Applies happen only from the main branch after approval, using a separate role assumed via OIDC so there are no static keys. I save the plan artifact and apply it, or ensure only one run per stack at a time so the reviewed plan matches what applies. Production applies may need a manual approval gate, and state locking prevents concurrent runs."
        },
        {
          q: "A plan shows your production database will be replaced. What do you do?",
          a: "Stop and read the reason: the plan marks which attribute forces replacement. Common causes are a renamed resource without a moved block, a changed immutable attribute like engine or identifier, or a provider upgrade changing defaults. I fix the code to avoid replacement, for example with a moved block or reverting the attribute, and plan again until it shows an in-place update or no change. I keep prevent_destroy and deletion protection on stateful resources so this cannot slip through."
        },
        {
          q: "How do you bring existing hand-built infrastructure under Terraform?",
          a: "I write import blocks with the resource address and the real ID, then run plan with -generate-config-out to draft the configuration. I clean the generated code into idiomatic, variable-driven form and run plan until it reports no changes, which proves code matches reality. Import is done in small batches per component into the right state file. For large estates, tools like Terraformer or cloud-specific exporters can help, but the output always needs refactoring."
        }
      ],
      quiz: [
        {
          q: "Why prefer for_each over count for a list of named buckets?",
          options: ["for_each is faster to apply", "Removing an item with count shifts indexes and can recreate other resources", "count does not support maps", "for_each stores no state"],
          answer: 1,
          why: "count addresses instances by index, so deleting one item renumbers the rest and Terraform plans to replace them. for_each keys by name so only the removed item is affected. Speed and state storage are not the difference."
        },
        {
          q: "What does terraform plan -detailed-exitcode return when changes are pending?",
          options: ["0", "1", "3", "2"],
          answer: 3,
          why: "Exit code 2 means success with changes, 0 means no changes and 1 means an error. That makes it ideal for scheduled drift detection."
        },
        {
          q: "What is the main purpose of state locking?",
          options: ["Encrypting secrets in state", "Preventing two concurrent operations from writing the same state", "Pinning provider versions", "Blocking destroy operations"],
          answer: 1,
          why: "Locking ensures only one plan or apply holds the state at a time, avoiding corruption and conflicting changes. Encryption, version pinning and prevent_destroy are separate features."
        },
        {
          q: "You renamed aws_instance.app to aws_instance.web. How do you avoid recreating it?",
          options: ["Add a moved block from the old address to the new one", "Run terraform refresh", "Add ignore_changes = all", "Use terraform taint"],
          answer: 0,
          why: "A moved block tells Terraform the object simply changed address, so the plan shows no destroy. Refresh only syncs attributes, ignore_changes does not affect addresses, and taint forces replacement."
        }
      ]
    },
    {
      id: "ansible",
      title: "Configuration management with Ansible",
      mins: 100,
      summary: "You will be able to write inventories, idempotent playbooks and reusable roles with handlers, variables and Vault-encrypted secrets. You will also be able to explain where Ansible fits next to Terraform and Packer-baked images, and pick the right tool for a given job.",
      sections: [
        {
          h: "How Ansible works",
          p: [
            "Ansible is agentless. A control node connects to targets over SSH (or WinRM for Windows), pushes small Python modules, runs them and removes them. There is no daemon to install on targets, which makes it easy to adopt on existing fleets.",
            "You describe tasks that call modules such as apt, dnf, copy, template, service and user. Good modules are declarative: you state the desired result (package present, service started) and the module decides whether anything needs to change. Ad hoc commands like ansible all -m ping are handy for quick checks; playbooks are what you commit."
          ]
        },
        {
          h: "Inventory and variables",
          p: [
            "The inventory lists hosts and groups. It can be a static INI or YAML file, or a dynamic inventory plugin that queries AWS EC2, Azure or GCP by tags, which is what you want for cloud fleets where hosts come and go.",
            "Variables come from many places with a defined precedence: role defaults (lowest), inventory group_vars and host_vars, play vars, role vars, and extra vars passed with -e (highest). Keep defaults in roles, environment-specific values in group_vars, and avoid scattering the same variable across many layers or debugging becomes painful."
          ],
          code: {
            lang: "yaml",
            src: [
              "# inventory/prod.yml",
              "all:",
              "  children:",
              "    web:",
              "      hosts:",
              "        web1.internal: {}",
              "        web2.internal: {}",
              "    db:",
              "      hosts:",
              "        db1.internal: { ansible_user: admin }",
              "",
              "# inventory/aws_ec2.yml (dynamic, needs amazon.aws collection)",
              "# plugin: amazon.aws.aws_ec2",
              "# regions: [us-east-1]",
              "# keyed_groups:",
              "#   - key: tags.Role",
              "#     prefix: role"
            ]
          }
        },
        {
          h: "Playbooks, idempotence and handlers",
          p: [
            "A playbook maps groups of hosts to tasks. Idempotence means running it twice leaves the system in the same state and the second run reports no changes. Declarative modules give you that for free; shell and command tasks do not, so guard them with creates, removes or changed_when, or replace them with a proper module.",
            "Handlers are tasks that run only when notified by a task that changed something, and they run once at the end of the play no matter how many tasks notified them. The classic use is restarting nginx only when its config file actually changed. Use --check and --diff to preview changes before applying, like a plan."
          ],
          code: {
            lang: "yaml",
            src: [
              "# site.yml",
              "- name: Configure web servers",
              "  hosts: web",
              "  become: true",
              "  vars:",
              "    nginx_port: 80",
              "  tasks:",
              "    - name: Install nginx",
              "      ansible.builtin.apt:",
              "        name: nginx",
              "        state: present",
              "        update_cache: true",
              "",
              "    - name: Deploy site config",
              "      ansible.builtin.template:",
              "        src: site.conf.j2",
              "        dest: /etc/nginx/conf.d/site.conf",
              "        mode: \"0644\"",
              "        validate: nginx -t -c %s",
              "      notify: Reload nginx",
              "",
              "    - name: Ensure nginx is running",
              "      ansible.builtin.service: { name: nginx, state: started, enabled: true }",
              "",
              "  handlers:",
              "    - name: Reload nginx",
              "      ansible.builtin.service: { name: nginx, state: reloaded }"
            ]
          }
        },
        {
          h: "Roles, collections and Vault",
          p: [
            "Roles package tasks, handlers, templates, files, defaults and vars in a standard directory layout so they can be reused across playbooks. Create one with ansible-galaxy role init. Collections bundle roles, modules and plugins and are how most modules ship today, for example amazon.aws or community.general. Pin them in a requirements.yml.",
            "Ansible Vault encrypts files or single variables with AES-256 so secrets can live in git. Decrypt at run time with --ask-vault-pass or a --vault-password-file that your CI pulls from a secrets manager. Mark tasks that handle secrets with no_log: true so values do not leak into logs. Many teams instead fetch secrets at runtime from AWS Secrets Manager or HashiCorp Vault using lookup plugins."
          ],
          code: {
            lang: "bash",
            src: [
              "ansible-galaxy role init roles/nginx",
              "ansible-galaxy collection install -r requirements.yml",
              "",
              "# Encrypt a secrets file and edit it later",
              "ansible-vault create group_vars/prod/vault.yml",
              "ansible-vault edit group_vars/prod/vault.yml",
              "",
              "# Preview, then apply, limited to one group",
              "ansible-playbook -i inventory/prod.yml site.yml --check --diff --limit web",
              "ansible-playbook -i inventory/prod.yml site.yml --limit web --vault-password-file ~/.vault_pass",
              "",
              "# Lint for bad practices",
              "ansible-lint site.yml"
            ]
          }
        },
        {
          h: "Ansible vs Terraform vs Packer images",
          p: [
            "Terraform provisions infrastructure through cloud APIs and tracks it in state: networks, load balancers, databases, IAM, instances. Ansible configures what runs inside machines and runs procedures in order: packages, files, users, rolling restarts. They overlap at the edges, but using each for its strength keeps things clear.",
            "Packer builds machine images (AMIs) ahead of time, often running Ansible as its provisioner. Baked, immutable images boot fast, are identical everywhere and are scanned before release, which suits Auto Scaling groups. Instead of patching servers in place you build a new image and roll the fleet. Containers push the same idea further, which is why Ansible usage has shifted toward bootstrapping, legacy fleets, network devices and orchestrating operational runbooks."
          ],
          list: [
            "Need a VPC, RDS and IAM roles: Terraform.",
            "Need to configure 300 existing VMs or network switches: Ansible.",
            "Need autoscaled instances that boot ready in seconds: Packer image (maybe built with Ansible), launched by Terraform.",
            "Need an ordered maintenance procedure like drain, patch, reboot, verify, one batch at a time: Ansible with serial."
          ]
        }
      ],
      cheats: [
        ["ansible all -i inv -m ping", "Check connectivity and Python on every host"],
        ["ansible-playbook --check --diff", "Dry run showing what would change"],
        ["--limit web1", "Restrict a run to a host or group"],
        ["become: true", "Escalate privileges, usually via sudo"],
        ["notify / handlers", "Run a task once at the end only if something changed"],
        ["changed_when / creates", "Make command and shell tasks report changes honestly and stay idempotent"],
        ["serial: 2", "Rolling execution in batches of two hosts"],
        ["group_vars/ host_vars/", "Inventory-scoped variables per group or host"],
        ["ansible-vault encrypt_string", "Encrypt a single value to paste into a vars file"],
        ["no_log: true", "Hide task input and output from logs"],
        ["ansible-galaxy role init", "Scaffold the standard role layout"]
      ],
      lab: {
        goal: "Configure two Docker containers acting as SSH hosts with an idempotent nginx role, and prove the second run changes nothing.",
        steps: [
          "Install Ansible locally: pipx install ansible-core (or pip install ansible-core in a venv) and run ansible --version.",
          "Start two targets with Python and SSH available, for example a Dockerfile FROM ubuntu:24.04 that installs openssh-server, python3 and sudo and adds your public key; run them publishing ports 2221 and 2222.",
          "Write inventory.yml with group web containing web1 (ansible_host 127.0.0.1, ansible_port 2221) and web2 (port 2222), then run ansible web -i inventory.yml -m ping.",
          "Run ansible-galaxy role init roles/nginx and add tasks to install nginx, template an index.html containing the inventory_hostname, and a handler that reloads nginx on change.",
          "Write site.yml applying the role to web with become: true and run ansible-playbook -i inventory.yml site.yml.",
          "Run the same command again and read the PLAY RECAP.",
          "Change the template text, run with --check --diff to preview, then apply and confirm only the template task and handler report changes."
        ],
        check: "The first run shows changed tasks, the second run's PLAY RECAP shows changed=0 for both hosts, and after the template edit only the template task changes and the reload handler fires once per host."
      },
      interview: [
        {
          q: "What does idempotent mean in Ansible and how do you ensure it?",
          a: "Idempotent means applying the playbook repeatedly converges to the same state and later runs report no changes. Built-in modules like apt, template and service check current state before acting, so I use them instead of shell commands wherever possible. When I must use command or shell, I add creates or removes, or changed_when and failed_when based on output. I verify by running twice in CI with Molecule and failing if the second run reports changes."
        },
        {
          q: "When would you use Ansible rather than Terraform?",
          a: "Terraform is for provisioning resources through APIs with a state model, so it owns VPCs, databases, IAM and instances. Ansible is for configuring inside hosts and running ordered procedures, such as installing agents, managing config files, or rolling restarts in batches with serial. In practice they work together: Terraform creates instances and Ansible or a Packer image configures them. Using Ansible to create cloud resources works but lacks Terraform's plan and state-based drift tracking."
        },
        {
          q: "Why bake images with Packer instead of configuring servers at boot?",
          a: "Baked images make boot fast and predictable, since packages and config are already installed, which matters for autoscaling during traffic spikes. Every instance is identical and the image can be scanned and tested before release, removing drift from in-place changes. The cost is a build pipeline and slower iteration for small config changes, so environment-specific values and secrets are still injected at boot via user data or a parameter store. Many teams combine both: bake the heavy, stable parts and configure lightly at startup."
        },
        {
          q: "How do you handle secrets in Ansible?",
          a: "Encrypt them with Ansible Vault, often in a vault.yml next to plain vars that reference the vaulted values, and supply the vault password in CI from a secrets manager rather than a file in the repo. Alternatively, use lookup plugins to fetch secrets at runtime from AWS Secrets Manager or HashiCorp Vault, which avoids secrets in git entirely and supports rotation. In both cases I set no_log: true on tasks that touch secrets and restrict who can decrypt per environment."
        },
        {
          q: "How would you patch a fleet of 50 web servers without downtime using Ansible?",
          a: "I would use serial to work in small batches, for example 10 percent at a time, with max_fail_percentage to stop if things go wrong. Each batch is removed from the load balancer, patched, rebooted with the reboot module, health-checked with uri or wait_for, then added back. pre_tasks and post_tasks handle the drain and re-register steps. In an immutable setup I would instead build a new image and do an instance refresh on the Auto Scaling group."
        }
      ],
      quiz: [
        {
          q: "When does an Ansible handler run?",
          options: ["Before every task", "Immediately each time it is notified", "Once at the end of the play, only if a notifying task changed something", "Only when run with --check"],
          answer: 2,
          why: "Handlers run once at the end of the play (or at a flush_handlers point) if any task that notified them reported changed. They are not triggered per task and are unrelated to check mode."
        },
        {
          q: "Which variable source has the highest precedence?",
          options: ["Role defaults", "group_vars", "host_vars", "Extra vars passed with -e"],
          answer: 3,
          why: "Extra vars on the command line override everything else. Role defaults are the lowest precedence, with inventory group and host vars in between."
        },
        {
          q: "A shell task reports changed on every run. What is the best fix?",
          options: ["Replace it with a dedicated module, or add creates or changed_when", "Add ignore_errors: true", "Run with --check", "Move it into a handler"],
          answer: 0,
          why: "A proper module checks state; creates and changed_when make command tasks report honestly. ignore_errors hides failures, check mode only previews, and moving it to a handler does not make it idempotent."
        },
        {
          q: "Which tool is the best fit for creating a VPC, subnets and an RDS instance?",
          options: ["Ansible", "Packer", "Terraform", "cloud-init"],
          answer: 2,
          why: "Terraform provisions cloud resources via APIs and tracks them in state with a reviewable plan. Ansible can call cloud APIs but lacks state-based drift tracking, Packer builds images, and cloud-init configures an instance at boot."
        }
      ]
    }
  ]
});
