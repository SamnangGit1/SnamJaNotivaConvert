import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { AuthProvider, PrismaClient, Theme } from "@prisma/client";
import pg from "pg";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const pool = new pg.Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    const guestUser = await prisma.user.upsert({
      where: { id: "seed-guest-user" },
      update: {},
      create: {
        id: "seed-guest-user",
        username: "guest_demo",
        firstName: "Guest",
        authProvider: AuthProvider.GUEST,
        settings: {
          create: {
            language: "en",
            theme: Theme.SYSTEM,
          },
        },
        usageStats: {
          create: {
            totalConversions: 0,
            totalFilesProcessed: 0,
            totalBytesProcessed: BigInt(0),
          },
        },
      },
    });

    const telegramUser = await prisma.user.upsert({
      where: { telegramId: BigInt(100000001) },
      update: {},
      create: {
        telegramId: BigInt(100000001),
        username: "convertx_demo",
        firstName: "ConvertX",
        lastName: "Demo",
        authProvider: AuthProvider.TELEGRAM,
        settings: {
          create: {
            language: "km",
            theme: Theme.DARK,
          },
        },
        usageStats: {
          create: {
            totalConversions: 0,
            totalFilesProcessed: 0,
            totalBytesProcessed: BigInt(0),
          },
        },
      },
    });

    console.log("Seeded users:", {
      guestId: guestUser.id,
      telegramUserId: telegramUser.id,
    });
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
