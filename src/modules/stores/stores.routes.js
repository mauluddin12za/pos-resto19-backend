import { randomBytes } from "node:crypto";
import express from "express";
import Joi from "joi";
import { verifyToken } from "../../common/middlewares/verifyToken.js";
import { authorizeRoles } from "../../common/middlewares/authorizeRole.js";
import { validate } from "../../common/middlewares/validation.js";
import { DEFAULT_STORE_ID, Store, STORE_ID_PATTERN } from "./stores.model.js";
import { getUserStores } from "./stores.service.js";

const router = express.Router();
const renameStoreSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
});
const createStoreSchema = renameStoreSchema.keys({
  storeId: Joi.string().trim().max(64).pattern(STORE_ID_PATTERN),
});

router.use(verifyToken);
router.get("/", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.json({ data: await getUserStores(req.user) });
});
router.post("/", authorizeRoles("superadmin"), validate(createStoreSchema), async (req, res) => {
  const { storeId, name } = req.body;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const store = await Store.create({
        storeId: storeId ?? `store-${randomBytes(8).toString("hex")}`,
        name,
      });
      return res.status(201).json({ data: store });
    } catch (error) {
      if (error.name !== "SequelizeUniqueConstraintError") throw error;
      if (storeId) return res.status(409).json({ message: "Store ID already exists" });
    }
  }
  res.status(503).json({ message: "Could not assign a store ID. Try again." });
});
router.patch("/:storeId", authorizeRoles("superadmin"), validate(renameStoreSchema), async (req, res) => {
  const store = await Store.findByPk(req.params.storeId);
  if (!store) return res.status(404).json({ message: "Store not found" });

  await store.update({ name: req.body.name });
  res.json({ data: store });
});

router.delete("/:storeId", authorizeRoles("superadmin"), async (req, res) => {
  const { storeId } = req.params;
  if (storeId.length > 64 || !STORE_ID_PATTERN.test(storeId)) {
    return res.status(404).json({ message: "Store not found" });
  }
  if (storeId === DEFAULT_STORE_ID) {
    return res.status(409).json({ message: "The default store cannot be deleted" });
  }

  try {
    const deleted = await Store.destroy({ where: { storeId } });
    if (!deleted) return res.status(404).json({ message: "Store not found" });
    res.sendStatus(204);
  } catch (error) {
    if (error.name !== "SequelizeForeignKeyConstraintError") throw error;
    res.status(409).json({ message: "Store has linked records or staff assignments" });
  }
});

export default router;
