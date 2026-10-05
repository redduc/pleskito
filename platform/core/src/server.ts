import Fastify from "fastify";
import Docker from "dockerode";
import fs from "fs/promises";

const app = Fastify();

const docker = new Docker({
  socketPath: "/var/run/docker.sock"
});

const APP_PREFIX = "pleskito-app-";
const NETWORK = "pleskito-net";

const APPS_DIRECTORY = "/srv/pleskito/apps";
const NGINX_DIRECTORY = "/srv/pleskito/config/nginx";


// ============================================================
// Helpers
// ============================================================

async function getFreePort(): Promise<number> {
  const containers = await docker.listContainers({ all: true });
  const usedPorts = new Set<number>();

  for (const container of containers) {
    for (const port of container.Ports ?? []) {
      if (port.PublicPort) {
        usedPorts.add(port.PublicPort);
      }
    }
  }

  for (let port = 10000; port < 11000; port++) {
    if (!usedPorts.has(port)) {
      return port;
    }
  }

  throw new Error("No free application port available");
}


function isValidAppName(name: string): boolean {
  return /^[a-z0-9-]+$/.test(name);
}


function isValidDomain(domain: string): boolean {
  return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain);
}


async function createNginxConfig(
  appName: string,
  domain: string,
  port: number
): Promise<void> {

  const config = `server {
    listen 80;
    server_name ${domain};

    location / {
        proxy_pass http://127.0.0.1:${port};

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
`;

  await fs.mkdir(NGINX_DIRECTORY, {
    recursive: true
  });

  await fs.writeFile(
    `${NGINX_DIRECTORY}/pleskito-${appName}.conf`,
    config
  );
}


async function deleteNginxConfig(
  appName: string
): Promise<void> {

  try {
    await fs.unlink(
      `${NGINX_DIRECTORY}/pleskito-${appName}.conf`
    );
  } catch {
    // Datei existiert bereits nicht mehr.
  }
}


// ============================================================
// Health
// ============================================================

app.get("/health", async () => {
  return {
    status: "ok",
    service: "pleskito-core"
  };
});


// ============================================================
// Containers
// ============================================================

app.get("/containers", async () => {

  const containers = await docker.listContainers({
    all: true
  });

  return containers.map(container => ({
    id: container.Id,
    name: container.Names[0]?.replace(/^\//, ""),
    image: container.Image,
    state: container.State,
    status: container.Status
  }));
});


app.post("/containers/:id/start", async (request, reply) => {

  const { id } =
    request.params as { id: string };

  try {

    await docker.getContainer(id).start();

    return {
      status: "ok",
      action: "start",
      container: id
    };

  } catch {

    reply.code(500);

    return {
      status: "error",
      message: "Container could not be started"
    };
  }
});


app.post("/containers/:id/stop", async (request, reply) => {

  const { id } =
    request.params as { id: string };

  try {

    await docker.getContainer(id).stop();

    return {
      status: "ok",
      action: "stop",
      container: id
    };

  } catch {

    reply.code(500);

    return {
      status: "error",
      message: "Container could not be stopped"
    };
  }
});


app.post("/containers/:id/restart", async (request, reply) => {

  const { id } =
    request.params as { id: string };

  try {

    await docker.getContainer(id).restart();

    return {
      status: "ok",
      action: "restart",
      container: id
    };

  } catch {

    reply.code(500);

    return {
      status: "error",
      message: "Container could not be restarted"
    };
  }
});


// ============================================================
// Applications
// ============================================================

app.get("/apps", async () => {

  const containers = await docker.listContainers({
    all: true
  });

  return containers
    .filter(container =>
      container.Labels?.["pleskito.managed"] === "true"
    )
    .map(container => {

      const port =
        container.Ports?.find(p => p.PublicPort);

      return {
        name: container.Labels["pleskito.app"],
        domain: container.Labels["pleskito.domain"],
        image: container.Image,
        state: container.State,
        status: container.Status,
        port: port?.PublicPort
      };
    });
});


// ============================================================
// Create Application
// ============================================================

app.post("/apps", async (request, reply) => {

  const body = request.body as {
    name?: string;
    domain?: string;
    image?: string;
  };

  if (!body.name) {
    reply.code(400);

    return {
      status: "error",
      message: "Application name is required"
    };
  }

  if (!body.domain) {
    reply.code(400);

    return {
      status: "error",
      message: "Domain is required"
    };
  }

  const appName = body.name.toLowerCase();
  const domain = body.domain.toLowerCase();

  if (!isValidAppName(appName)) {
    reply.code(400);

    return {
      status: "error",
      message: "Invalid application name"
    };
  }

  if (!isValidDomain(domain)) {
    reply.code(400);

    return {
      status: "error",
      message: "Invalid domain"
    };
  }

  const image =
    body.image ?? "nginx:alpine";

  const containerName =
    `${APP_PREFIX}${appName}`;

  const appDirectory =
    `${APPS_DIRECTORY}/${appName}`;

  try {

    const port = await getFreePort();

    await docker.pull(image);

    await fs.mkdir(appDirectory, {
      recursive: true
    });

    await fs.writeFile(
      `${appDirectory}/index.html`,
      `<h1>Pleskito</h1>
<p>Application: ${appName}</p>
<p>Domain: ${domain}</p>`
    );

    const container =
      await docker.createContainer({

        name: containerName,

        Image: image,

        Labels: {
          "pleskito.managed": "true",
          "pleskito.app": appName,
          "pleskito.domain": domain
        },

        ExposedPorts: {
          "80/tcp": {}
        },

        HostConfig: {

          RestartPolicy: {
            Name: "unless-stopped"
          },

          NetworkMode: NETWORK,

          Binds: [
            `${appDirectory}:/usr/share/nginx/html`
          ],

          PortBindings: {
            "80/tcp": [{
              HostIp: "127.0.0.1",
              HostPort: String(port)
            }]
          }
        }
      });

    await container.start();

    await createNginxConfig(
      appName,
      domain,
      port
    );

    reply.code(201);

    return {
      status: "ok",

      app: {
        name: appName,
        container: containerName,
        image,
        port,
        domain
      }
    };

  } catch (error) {

    console.error(error);

    reply.code(500);

    return {
      status: "error",
      message: "Application could not be created"
    };
  }
});


// ============================================================
// Start Application
// ============================================================

app.post("/apps/:name/start", async (request, reply) => {

  const { name } =
    request.params as { name: string };

  try {

    await docker
      .getContainer(`${APP_PREFIX}${name}`)
      .start();

    return {
      status: "ok",
      action: "start",
      app: name
    };

  } catch {

    reply.code(500);

    return {
      status: "error",
      message: "Application could not be started"
    };
  }
});


// ============================================================
// Stop Application
// ============================================================

app.post("/apps/:name/stop", async (request, reply) => {

  const { name } =
    request.params as { name: string };

  try {

    await docker
      .getContainer(`${APP_PREFIX}${name}`)
      .stop();

    return {
      status: "ok",
      action: "stop",
      app: name
    };

  } catch {

    reply.code(500);

    return {
      status: "error",
      message: "Application could not be stopped"
    };
  }
});


// ============================================================
// Restart Application
// ============================================================

app.post("/apps/:name/restart", async (request, reply) => {

  const { name } =
    request.params as { name: string };

  try {

    await docker
      .getContainer(`${APP_PREFIX}${name}`)
      .restart();

    return {
      status: "ok",
      action: "restart",
      app: name
    };

  } catch {

    reply.code(500);

    return {
      status: "error",
      message: "Application could not be restarted"
    };
  }
});


// ============================================================
// Delete Application
// ============================================================

app.delete("/apps/:name", async (request, reply) => {

  const { name } =
    request.params as { name: string };

  try {

    const container =
      docker.getContainer(`${APP_PREFIX}${name}`);

    await container.remove({
      force: true
    });

    await deleteNginxConfig(name);

    return {
      status: "ok",
      action: "delete",
      app: name
    };

  } catch {

    reply.code(500);

    return {
      status: "error",
      message: "Application could not be deleted"
    };
  }
});


// ============================================================
// Start Core
// ============================================================

app.listen({
  port: 4000,
  host: "0.0.0.0"
});

