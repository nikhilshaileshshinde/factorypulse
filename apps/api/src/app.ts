// Builds the Fastify app without starting it, so tests can call routes in-process with app.inject().
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { type FastifyInstance } from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import type { Config } from "./config.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { healthRoutes } from "./routes/health.ts";
import { machineRoutes } from "./routes/machines.ts";
import { telemetryRoutes } from "./routes/telemetry.ts";

export interface AppDeps {
  config: Config;
  prisma: PrismaClient;
}

export async function buildApp({ config, prisma }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: config.LOG_LEVEL } });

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
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  const typed = app.withTypeProvider<ZodTypeProvider>();
  healthRoutes(typed, prisma);
  machineRoutes(typed, prisma);
  telemetryRoutes(typed, prisma);

  return app;
}
