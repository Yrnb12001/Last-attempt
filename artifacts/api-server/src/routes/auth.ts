import { Router } from "express";

const router = Router();

router.post("/auth/login", (req, res) => {
  const { password } = req.body as { password?: string };
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminPassword) {
    return res.status(500).json({ error: "Admin password not configured" });
  }

  if (!password || password !== adminPassword) {
    return res.status(401).json({ error: "Incorrect password" });
  }

  return res.json({ ok: true, token: adminPassword });
});

router.post("/auth/verify", (req, res) => {
  const { token } = req.body as { token?: string };
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminPassword || !token || token !== adminPassword) {
    return res.status(401).json({ ok: false });
  }

  return res.json({ ok: true });
});

export default router;
