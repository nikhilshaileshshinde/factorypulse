// Fills a fresh database with the demo plant and one user per role. Run with `npm run db:seed`.
import { createPrismaClient } from "../src/db.ts";
import { seedDatabase } from "../src/seed/seedDatabase.ts";

const prisma = createPrismaClient();
try {
  await seedDatabase(prisma);
  const [machines, users] = await Promise.all([prisma.machine.count(), prisma.user.count()]);
  console.log(`Seeded ${machines} machines and ${users} demo users.`);
} finally {
  await prisma.$disconnect();
}
