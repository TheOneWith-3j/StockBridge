# IBM Cloud deployment

This document describes the smallest IBM Cloud deployment that matches the
current PR2 scope: S1 Historical Lookup and S2 ROI Calculator.

The local Docker Compose stack is not copied directly to IBM Cloud. Compose is
for local orchestration; Code Engine runs each long-lived container as an
independent application.

## 0. Create and secure the IBM Cloud account

1. Open the [IBM Cloud account sign-up page](https://cloud.ibm.com/registration).
2. Create or use an IBMid and verify the email address.
3. Complete the identity and billing verification requested by IBM. IBM may
   request a payment card even when you intend to use trial or Lite resources.
   Account terms, free credits, and service availability can change, so read
   the current offer shown during registration.
4. Open **Manage > Billing and usage** immediately after signing in.
5. Review the current account plan, remaining promotional credit, spending
   notifications, and payment method. Do not start a paid PostgreSQL plan just
   to test the account.
6. Open **Manage > Access (IAM)** and create an API key only when CLI access is
   needed. Store it in a password manager or a local secret store. Do not put
   it in `.env`, Git, a pull request, or chat.

Creating the account and signing in does not deploy StockBridge. Charges begin
only when billable resources or usage are provisioned, but the exact free
allowances and prices must be checked in the account's current pricing view.

## Target deployment

```text
Vercel client
    |
    v
Code Engine primary registry <-> Code Engine backup registry
    |                                  |
    +-----------> S1 Historical Lookup |
    +-----------> S2 ROI Calculator    |
                         |
                         v
              IBM Cloud Databases for PostgreSQL

Code Engine data-loader job
    |
    +--> PostgreSQL (writer credentials only)
```

The client remains on Vercel because it is already configured there. The
backend services and registries run on Code Engine. PostgreSQL should be an IBM
managed database, not a PostgreSQL container with an ephemeral Code Engine
filesystem.

## What each IBM service does

| Workload | Code Engine resource | Why |
|---|---|---|
| `registry-primary` | Application | Long-running registry and heartbeat endpoint |
| `registry-backup` | Application | Independent registry failover target |
| `s1-historical-lookup` | Application | Public HTTP analysis service |
| `s2-roi` | Application | Public HTTP analysis service |
| `data-loader` | Job | One-shot database seed/load operation |
| PostgreSQL | IBM Cloud Databases for PostgreSQL | Persistent database |
| Client | Existing Vercel project | Browser-facing frontend |

Code Engine applications have public HTTPS URLs. Those URLs are important
because the browser must not receive Docker-only names such as
`http://s1-historical-lookup:5001`.

## Required cloud resources

Before deploying, obtain or create:

1. An IBM Cloud resource group.
2. An IBM Container Registry namespace.
3. A Code Engine project and region.
4. An IBM Cloud Databases for PostgreSQL instance.
5. An IBM Cloud API key with permission to push images and manage the Code
   Engine project.

Do not commit the API key, database password, Alpha Vantage key, or any
generated connection string.

## 1. Prepare the account without deploying workloads

After account creation, perform only these low-risk setup steps:

1. Choose a resource group, or create one named something like
   `stockbridge-course`.
2. Choose one Code Engine region close to the intended audience.
3. Create a Code Engine project, for example `stockbridge-pr2`.
4. Install the IBM Cloud CLI and Code Engine plugin locally.
5. Authenticate with the API key or browser SSO and select the resource group,
   region, and Code Engine project.
6. Stop here if the goal is only preparation. Do not create the PostgreSQL
   instance, Code Engine applications, loader job, or registry images yet.

The empty project is an organizational container. It is not the deployed
application and does not make the local StockBridge system available online.

## Credit-safe preparation

There are two different meanings of "set up":

- **Prepare:** install the CLI, create image names, build images locally, and
  write configuration. This does not require a running IBM workload.
- **Deploy:** push images and create Code Engine applications, jobs, and a
  managed PostgreSQL instance. These resources may consume IBM credits.

For a no-cost preparation pass, stop after local image builds and documentation.
You may also create an empty Code Engine project for organization, but do not
create the database or applications yet. Container Registry storage and managed
PostgreSQL are not part of a zero-cost pause plan.

When you are ready for a short demonstration, provision the database, run the
loader, deploy the four applications, test them, and then delete the database
and workloads. Deleting the resources is safer than assuming that a stopped
managed database has no charge. Keep the image tag and deployment values in a
private password manager or local untracked file so the demonstration can be
recreated later.

## Image build and push

Set these values in the shell only. Do not put real values in a committed
file:

```bash
export IBM_REGION="<code-engine-region>"
export ICR_HOST="<regional-container-registry-host>"
export ICR_NAMESPACE="<container-registry-namespace>"
export IMAGE_TAG="pr2-$(git rev-parse --short HEAD)"
```

Log in to IBM Cloud, select the resource group, and log in to the regional
registry. The exact login method depends on the IBM CLI installation:

```bash
ibmcloud login --sso
ibmcloud target -r "$IBM_REGION" -g "<resource-group>"
ibmcloud cr login
ibmcloud ce project select -n "<code-engine-project>"
```

Build and push the four backend images:

```bash
docker build -f registry/Dockerfile \
  -t "$ICR_HOST/$ICR_NAMESPACE/stockbridge-registry:$IMAGE_TAG" .
docker build -f services/s1-historical-lookup/Dockerfile \
  -t "$ICR_HOST/$ICR_NAMESPACE/stockbridge-s1:$IMAGE_TAG" .
docker build -f services/s2-roi/Dockerfile \
  -t "$ICR_HOST/$ICR_NAMESPACE/stockbridge-s2:$IMAGE_TAG" .
docker build -f data-loader/Dockerfile \
  -t "$ICR_HOST/$ICR_NAMESPACE/stockbridge-loader:$IMAGE_TAG" .

docker push "$ICR_HOST/$ICR_NAMESPACE/stockbridge-registry:$IMAGE_TAG"
docker push "$ICR_HOST/$ICR_NAMESPACE/stockbridge-s1:$IMAGE_TAG"
docker push "$ICR_HOST/$ICR_NAMESPACE/stockbridge-s2:$IMAGE_TAG"
docker push "$ICR_HOST/$ICR_NAMESPACE/stockbridge-loader:$IMAGE_TAG"
```

The registry image is used twice with different `NODE_ROLE` and `PORT`
settings. The image tag should be an immutable commit-based tag rather than
`latest`, so the deployed version can be identified during the presentation.

## Database setup

Create the managed PostgreSQL database first. Apply
[`database/init.sql`](../database/init.sql) using the database administrator
connection, then create or confirm the writer and reader credentials.

The database connection values required by the services are:

| Variable | Used by |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME` | S1, S2, loader |
| `DB_USER_RO`, `DB_PASSWORD_RO` | S1, S2 |
| `DB_USER_RW`, `DB_PASSWORD_RW` | Loader job |
| `DB_SSL=true` | S1, S2, loader |
| `DB_CA_CERT` | S1, S2, loader; managed PostgreSQL CA certificate |

The loader job then runs the checked-in seed dataset. The Alpha Vantage key is
only needed if the job is changed from `seed` to `load`.

## Code Engine application configuration

Create a registry access secret using an IBM Container Registry API key, then
create the applications from their pushed images. The command shape is:

```bash
ibmcloud ce secret create --format registry \
  --name stockbridge-registry \
  --server "$ICR_HOST" \
  --username iamapikey \
  --password "<api-key>"

ibmcloud ce app create \
  --name registry-primary \
  --image "$ICR_HOST/$ICR_NAMESPACE/stockbridge-registry:$IMAGE_TAG" \
  --registry-secret stockbridge-registry \
  --port 4001 \
  --min-scale 1 \
  --max-scale 1 \
  --env NODE_ROLE=PRIMARY \
  --env PORT=4001
```

Create the backup registry similarly with `NODE_ROLE=BACKUP`, `PORT=4002`, and
the backup application's public URL as `PEER_REGISTRY_URL`. Once the public
URLs are known, create or update S1 and S2 with:

```text
SERVICE_URL=<the application's public HTTPS URL>
PRIMARY_REGISTRY_URL=<primary registry HTTPS URL>
BACKUP_REGISTRY_URL=<backup registry HTTPS URL>
DB_HOST=<managed PostgreSQL host>
DB_PORT=<managed PostgreSQL port>
DB_NAME=<managed PostgreSQL database>
DB_USER_RO=<reader username>
DB_PASSWORD_RO=<reader password>
DB_SSL=true
DB_CA_CERT=<managed PostgreSQL CA certificate>
```

Database passwords should be injected from Code Engine secrets rather than
stored as literal values in shell history or deployment documentation.

## Deployment order

Deploy in this order:

1. Managed PostgreSQL instance.
2. Schema and roles from `database/init.sql`.
3. Primary and backup registries.
4. S1 and S2 applications.
5. Loader job and seed data.
6. Vercel client configuration pointing to the two public registry URLs.
7. End-to-end checks from a browser outside the local network.

The loader must complete successfully before S1 and S2 are considered ready
for real queries. The application health endpoints can be checked with:

```text
GET /health
GET /api/health
```

## Current readiness

The Toronto staging deployment for the current PR2 scope is working:

| Workload | Status |
|---|---|
| Primary and backup registries | Ready |
| S1 Historical Stock Lookup | Ready |
| S2 ROI Calculator | Ready |
| PostgreSQL schema and roles | Initialized |
| Seed loader job | Completed successfully; 2,000 rows loaded |
| Vercel client | Deferred for presentation testing with the local client |

The public service URLs are:

- Primary registry: `https://registry-primary.2h393sjri6u3.ca-tor.codeengine.appdomain.cloud`
- Backup registry: `https://registry-backup.2h393sjri6u3.ca-tor.codeengine.appdomain.cloud`
- S1: `https://s1-historical-lookup.2h393sjri6u3.ca-tor.codeengine.appdomain.cloud`
- S2: `https://s2-roi.2h393sjri6u3.ca-tor.codeengine.appdomain.cloud`

Do not add S3-S5 or an observability dashboard to the IBM deployment until
the current two-service presentation is complete.

## Pausing and removing the staging deployment

Code Engine applications can be scaled down, but a managed PostgreSQL
instance, container image storage, and other provisioned services may still
incur charges. For a credit-safe pause:

1. Export or record the image tag and non-secret configuration.
2. Verify the browser and API demonstration is complete.
3. Delete the Code Engine applications and the loader job.
4. Delete the managed PostgreSQL instance after confirming no data must be
   retained.
5. Delete unused container images if registry storage is billable.
6. Confirm in the IBM Cloud billing/resource view that no billable resources
   remain.

If data must be retained, keep a local database backup and recreate the
managed database for the next demonstration instead of leaving it running.

Official references:

- [Deploying an image from IBM Container Registry](https://cloud.ibm.com/docs/codeengine?topic=codeengine-deploy-app-crimage)
- [Code Engine environment variables and secrets](https://cloud.ibm.com/docs/codeengine?topic=codeengine-envvar)
- [IBM Cloud Databases for PostgreSQL](https://cloud.ibm.com/docs/databases-for-postgresql)
