// Every video ID below was checked against YouTube's oEmbed endpoint on 2026-12-16.
(function (V) {
  V.modules.m10 = [
    { y: "klyAhaklGNU", t: "HashiCorp Vault Tutorial for Beginners - What, Why and How", c: "TechWorld with Nana", w: "A clear what-why-how of Vault to consolidate the module's first lesson before you tackle the Azure and OpenShift material." },
    { y: "vwDezts_aFg", t: "OpenShift in 1 hour with Demo | Most Popular Kubernetes Platform used by Organizations", c: "Abhishek.Veeramalla", w: "An hour-long OpenShift walkthrough with a live demo that ties together Routes, projects, builds and security from the last lesson." }
  ];
  Object.assign(V.lessons, {
    "vault-secrets": [
      { y: "M8PGr-pINnM", t: "HashiCorp Vault - Dynamic Database Credentials", c: "Bryan Krausen", w: "Watch the database secrets engine issue and revoke short-lived database users, the same flow as this lesson's lab." },
      { y: "s4zyYawoWA4", t: "Vault Secrets Operator for Kubernetes and Vault Release 1.14", c: "HashiCorp, an IBM Company", w: "HashiCorp's own introduction to the Vault Secrets Operator and its CRDs, useful before the VSO implement problem." },
      { y: "vNsEAmNPwH0", t: "OpenBao: Horizontally Scaling Secrets Management - Alexander Scheel, ControlPlane", c: "The Linux Foundation", w: "A maintainer's talk on where OpenBao is heading, so you can speak about the fork with current detail." }
    ],
    "azure-for-devops": [
      { y: "liRgZeF6mbk", t: "90% Of Azure EXPLAINED In 20 Minutes | COMPLETE Crash Course For Beginners", c: "Vishakha Sadhwani", w: "A fast tour of the core Azure services to reinforce the AWS-to-Azure mapping table." },
      { y: "i2GobU0Wg48", t: "AKS Workload Identity - Quick Tutorial", c: "Azure Kubernetes Service (AKS)", w: "The AKS team walking through workload identity end to end, matching the lab's federated credential setup." },
      { y: "b4g13fPKROI", t: "Terraform vs Bicep: The One To Use For Azure IaC?", c: "Aleksi Partanen - Master Microsoft Fabric", w: "A short, opinionated take on Terraform versus Bicep to compare with this lesson's decision guide." }
    ],
    "azure-devops-pipelines": [
      { y: "saTUeR_U3lA", t: "Azure DevOps Workload Identity Federation with Azure Overview. NO MORE SECRETS!", c: "John Savill's Technical Training", w: "John Savill explains workload identity federation for service connections in depth, including how the token exchange works." },
      { y: "e0bF1LlclEs", t: "(Simple?) Real World Azure Pipelines YAML Walkthrough", c: "Julie Ng", w: "A real-world multi-stage YAML pipeline with templates, good for seeing how the pieces fit in a production repo." },
      { y: "4BibQ69MD8c", t: "Azure DevOps Tutorial for Beginners | CI/CD with Azure Pipelines", c: "TechWorld with Nana", w: "A beginner-friendly tour of Azure DevOps and Pipelines if the portal is new to you." }
    ],
    "openshift-platform": [
      { y: "ZsOR8RkAOwI", t: "Kubernetes vs. OpenShift", c: "IBM Technology", w: "A concise whiteboard comparison of Kubernetes and OpenShift to rehearse the interview answer on what OpenShift adds." },
      { y: "VtIxFh6cO0Q", t: "Get Started with Security Context Constraints on Red Hat OpenShift", c: "IBM Developer", w: "Hands-on look at Security Context Constraints, the source of most permission-denied surprises after migrating." },
      { y: "655jwHpIyMM", t: "Installing Red Hat OpenShift Local on Linux (Formerly CodeReady Containers - CRC) | techbeatly", c: "techbeatly", w: "Step-by-step OpenShift Local (CRC) install if you choose the laptop path for the lab." }
    ]
  });
})(window.DEVOPS_VIDEOS);
