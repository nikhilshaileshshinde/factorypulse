// Builds the Fastify app without starting it, so tests can call routes in-process with app.inject().
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { authenticate } from "./auth/guards.ts";
import type { Config } from "./config.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import type { LiveHub } from "./live/hub.ts";
import { liveRoutes } from "./live/socket.ts";
import { alertRoutes } from "./routes/alerts.ts";
import { auditRoutes } from "./routes/audit.ts";
import { authRoutes } from "./routes/auth.ts";
import { downtimeRoutes } from "./routes/downtime.ts";
import { healthRoutes } from "./routes/health.ts";
import { kpiRoutes } from "./routes/kpi.ts";
import { machineRoutes } from "./routes/machines.ts";
import { simulatorRoutes } from "./routes/simulator.ts";
import { telemetryRoutes } from "./routes/telemetry.ts";
import type { SpikeQueue } from "./simulator/spikes.ts";

export interface AppDeps {
  config: Config;
  prisma: PrismaClient;
  hub: LiveHub;
  spikes: SpikeQueue;
}

export async function buildApp({ config, prisma, hub, spikes }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: config.LOG_LEVEL },
    // Believe X-Forwarded-For only for as many hops as there are real proxies; the rest could be forged.
    trustProxy: (_address, hop) => hop < config.TRUST_PROXY_HOPS,
  });

  // Zod does both jobs: validating requests and serialising (and therefore filtering) responses.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Registered before the routes: the plugin collects each route's schema as the route is added.
  await app.register(swagger, {
    openapi: {
      info: {
        title: "FactoryPulse API",
        description: "Machines, telemetry, OEE and alerts for a synthetic factory.",
        version: "0.1.0",
      },
      components: { securitySchemes: { bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" } } },
      security: [{ bearer: [] }],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  await app.register(cookie);
  await app.register(jwt, {
    secret: config.JWT_SECRET,
    sign: { algorithm: "HS256", expiresIn: "15m" },
    // Pinned, so a token cannot pick its own algorithm.
    verify: { algorithms: ["HS256"] },
  });
  await app.register(rateLimit, { global: false });
  // Clients only send tiny messages, so anything large is refused.
  await app.register(websocket, { options: { maxPayload: 8192 } });

  const open = app.withTypeProvider<ZodTypeProvider>();
  healthRoutes(open, prisma);
  authRoutes(open, prisma, config);
  liveRoutes(open, hub); // authenticates with its first message instead of a header

  // Everything registered in this scope needs a valid access token, so a new route is protected by default.
  await app.register(async (scope) => {
    scope.addHook("onRequest", authenticate);
    const secured = scope.withTypeProvider<ZodTypeProvider>();
    machineRoutes(secured, prisma);
    telemetryRoutes(secured, prisma);
    alertRoutes(secured, prisma, hub);
    auditRoutes(secured, prisma);
    simulatorRoutes(secured, prisma, config, spikes);
    kpiRoutes(secured, prisma, config);
    downtimeRoutes(secured, prisma);
  });

  return app;
}
