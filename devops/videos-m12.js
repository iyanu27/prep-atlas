// Every video ID below was checked against YouTube's oEmbed endpoint on 2026-12-16.
(function (V) {
  V.modules.m12 = [
    { y: "N-ldeZTyBKg", t: "What is Build Automation? | What are Build Tools? | CI/CD | Geekific", c: "Geekific", w: "A short, clear framing of what build tools do and where they sit in CI/CD, good before starting the module." },
    { y: "17sctG_Xdds", t: "Software Artifacts Explained: What They Are, Why They Matter, and How to Manage Them", c: "Harness", w: "Five minutes on what an artifact is and why you version, store and promote it instead of rebuilding, the idea that ties the four lessons together." }
  ];
  Object.assign(V.lessons, {
    "build-tools": [
      { y: "Xatr8AZLOsE", t: "Maven Tutorial - Crash Course", c: "Marco Codes", w: "A practical crash course on pom.xml, dependencies, the lifecycle and plugins, matching the Maven section of this lesson." },
      { y: "Lndu6qqoyp4", t: "npm ci vs npm install : and why you should use npm ci for your node.js devops pipelines", c: "Chris Hay", w: "Shows the lockfile behaviour of npm ci in a pipeline context, the same rule this lesson applies to every stack." },
      { y: "_Q9KSFUZH0c", t: "Docker Multi-Stage Builds - Fast and Efficient Dockerfiles", c: "Depot", w: "A compact explanation of multi-stage builds and layer caching to go with the per-stack Dockerfiles." }
    ],
    "artifact-repositories": [
      { y: "W8eBHd3BlOc", t: "Managing Your Components with Nexus Repository", c: "Sonatype", w: "Sonatype's own short overview of hosted, proxy and group repositories in Nexus." },
      { y: "ri3DqwAbQWg", t: "Nexus Repository Manager Tutorials [Full Course in 30mins]", c: "Devops With Mike", w: "A hands-on walkthrough of installing Nexus, creating repositories and deploying from Maven, close to this lesson's lab." },
      { y: "qr7kZ_Nluww", t: "Introduction to Artifactory on the JFrog Platform", c: "JFrog", w: "JFrog's tour of local, remote and virtual repositories, useful for mapping Nexus terms onto Artifactory." }
    ],
    "app-servers-tomcat": [
      { y: "XABDkzxA6hM", t: "Tomcat vs Apache: What's the difference?", c: "Cameron McKenzie", w: "Clears up the common confusion between the Apache HTTP Server and Tomcat, and where each sits in a three-tier set-up." },
      { y: "qDdDBA8DmIc", t: "Run a Java WAR in Docker with the Official Tomcat Image (Docker Lesson 09)", c: "DevOps Simplified", w: "Deploys a WAR on the official Tomcat image, including the empty webapps folder, as in the lab." },
      { y: "qOt4vOkk49k", t: "No more Xmx!   Adaptable Heap Sizing for Containerized Java Applications by Jonathan Joo", c: "Devoxx", w: "A conference talk on why fixed heap sizes fit containers badly, deeper background for the JVM memory section." }
    ],
    "classic-enterprise-pipeline": [
      { y: "5DGAZ7iOL5s", t: "Implementing CICD Project| Declarative |Github, Jenkins, Maven, Sonarqube, Tomcat, AWS S3| English |", c: "DevOps Discovery", w: "A long end-to-end build of the GitHub, Jenkins, Maven, SonarQube and Tomcat pipeline; follow along for the lab." },
      { y: "BT5ZmZmQaIU", t: "Jenkins Integration with GIT Maven Sonarqube Nexus Tomcat || Continuous Integration and Deployment", c: "BCReddy Devops", w: "Wires Nexus into the same pipeline, showing the credentials and distributionManagement steps in Jenkins." },
      { y: "AMopB9C2bH8", t: "Working with Flyway Migrations in a Spring Boot Application", c: "IntelliJ IDEA, a JetBrains IDE", w: "A short, clean demo of versioned Flyway migrations running at Spring Boot startup." }
    ]
  });
})(window.DEVOPS_VIDEOS);
