import { Router } from "express";
import { db, leadsTable } from "@workspace/db";
import { desc, eq, sql } from "drizzle-orm";
import { SubmitLeadBody } from "@workspace/api-zod";
import nodemailer from "nodemailer";

const router = Router();

const OWNER_EMAIL = "lehnermikiah1@gmail.com";
const OWNER_PHONE = "989-330-7451";

function calcScore(condition: string): "hot" | "warm" | "normal" {
  if (condition === "junk" || condition === "poor") return "hot";
  if (condition === "fair") return "warm";
  return "normal";
}

function getTransporter() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return null;
}

async function sendEmails(lead: typeof leadsTable.$inferSelect) {
  const transporter = getTransporter();
  if (!transporter) return;

  const vehicleInfo = `${lead.vehicleYear} ${lead.vehicleMake} ${lead.vehicleModel}`;
  const scoreLabel = lead.score.toUpperCase();

  try {
    await transporter.sendMail({
      from: process.env.SMTP_USER,
      to: OWNER_EMAIL,
      subject: `[${scoreLabel} LEAD] New vehicle request from ${lead.fullName}`,
      html: `
        <h2>New Lead - ${scoreLabel}</h2>
        <p><strong>Name:</strong> ${lead.fullName}</p>
        <p><strong>Phone:</strong> ${lead.phone}</p>
        <p><strong>Email:</strong> ${lead.email || "N/A"}</p>
        <p><strong>Vehicle:</strong> ${vehicleInfo}</p>
        <p><strong>Condition:</strong> ${lead.condition}</p>
        <p><strong>Location:</strong> ${lead.location || "N/A"}</p>
        <p><strong>Submitted:</strong> ${new Date(lead.createdAt).toLocaleString()}</p>
        <p>Call them at: <a href="tel:${lead.phone}">${lead.phone}</a></p>
      `,
    });
  } catch (err) {
    console.error("Failed to send owner email:", err);
  }

  if (lead.email) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_USER,
        to: lead.email,
        subject: "We received your vehicle request — Lehner's Cash for Cars",
        html: `
          <h2>Thanks for reaching out, ${lead.fullName}!</h2>
          <p>We received your request for your <strong>${vehicleInfo}</strong>.</p>
          <p>Thanks for contacting Lehner's Cash for Cars. We will review your vehicle and reach out shortly.</p>
          <p>If you have any questions, feel free to call us directly at <strong>${OWNER_PHONE}</strong>.</p>
          <br/>
          <p>— Mikiah Lehner<br/>Lehner's Cash for Cars</p>
        `,
      });
    } catch (err) {
      console.error("Failed to send customer email:", err);
    }
  }
}

router.post("/leads", async (req, res) => {
  const parsed = SubmitLeadBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid lead data" });
  }

  const { honeypot, fullName, phone, email, vehicleYear, vehicleMake, vehicleModel, condition, location } = parsed.data;

  if (honeypot) {
    return res.status(201).json({ id: 0, fullName, phone, email: email ?? null, vehicleYear, vehicleMake, vehicleModel, condition, location: location ?? null, score: "normal", createdAt: new Date().toISOString() });
  }

  const score = calcScore(condition);

  const [lead] = await db
    .insert(leadsTable)
    .values({ fullName, phone, email: email ?? null, vehicleYear, vehicleMake, vehicleModel, condition, location: location ?? null, score })
    .returning();

  await sendEmails(lead);

  return res.status(201).json({ ...lead, createdAt: lead.createdAt.toISOString() });
});

router.get("/leads/stats", async (_req, res) => {
  const [total] = await db.select({ count: sql<number>`count(*)` }).from(leadsTable);
  const [hot] = await db.select({ count: sql<number>`count(*)` }).from(leadsTable).where(eq(leadsTable.score, "hot"));
  const [warm] = await db.select({ count: sql<number>`count(*)` }).from(leadsTable).where(eq(leadsTable.score, "warm"));
  const [normal] = await db.select({ count: sql<number>`count(*)` }).from(leadsTable).where(eq(leadsTable.score, "normal"));

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [todayCount] = await db.select({ count: sql<number>`count(*)` }).from(leadsTable).where(sql`${leadsTable.createdAt} >= ${today}`);

  return res.json({
    total: Number(total.count),
    hot: Number(hot.count),
    warm: Number(warm.count),
    normal: Number(normal.count),
    today: Number(todayCount.count),
  });
});

router.get("/leads", async (_req, res) => {
  const leads = await db.select().from(leadsTable).orderBy(desc(leadsTable.createdAt));
  return res.json(leads.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })));
});

router.get("/leads/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, id));
  if (!lead) return res.status(404).json({ error: "Lead not found" });

  return res.json({ ...lead, createdAt: lead.createdAt.toISOString() });
});

router.delete("/leads/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

  const [deleted] = await db.delete(leadsTable).where(eq(leadsTable.id, id)).returning();
  if (!deleted) return res.status(404).json({ error: "Lead not found" });

  return res.json({ ...deleted, createdAt: deleted.createdAt.toISOString() });
});

export default router;
